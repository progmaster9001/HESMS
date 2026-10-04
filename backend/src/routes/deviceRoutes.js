import express, { Router } from 'express';
import { publishChange } from '../lib/changeFeed.js';
import { logger } from '../lib/logger.js';
import { parseAttendanceLines, recordPunches, touchDevice } from '../services/attendanceService.js';

/**
 * The endpoints attendance devices call: ZKTeco's ADMS / "PUSH" protocol (also used by many
 * compatible brands). On the device: Menu › Comm. › Cloud Server Setting — server address = this
 * computer's IP, port = the API's port (5000), HTTPS off. Mounted at /iclock, outside /api: devices
 * can't sign in, so instead each device must be allowed on Employee Management › Configuration
 * before its punches are accepted (see AttendanceDevice).
 *
 *   GET  /iclock/cdata?SN=…            handshake: the device asks for its options
 *   POST /iclock/cdata?SN=…&table=ATTLOG&Stamp=…   punches, one per line
 *   GET  /iclock/getrequest?SN=…       "any commands for me?" (polled every few seconds): none
 *   POST /iclock/devicecmd?SN=…        results of commands: acknowledged
 *
 * Every reply is plain text. Other tables (operation logs, user info) are acknowledged and
 * dropped; the options ask the device to upload attendance logs only — never fingerprints or
 * photos.
 */

const SERIAL = /^[A-Za-z0-9_-]{1,64}$/;
const text = (res, status, body) => res.status(status).type('text/plain').send(body);

/** The serial number from the query, or a 400 reply (and null). */
async function deviceOf(req, res) {
  const serial = typeof req.query.SN === 'string' ? req.query.SN.trim() : '';
  if (!SERIAL.test(serial)) {
    text(res, 400, 'ERROR: missing serial number');
    return null;
  }
  const { device, created } = await touchDevice(serial, req.ip ?? '');
  if (created) publishChange(['attendanceDevices']); // Configuration lists it, waiting to be allowed
  return device;
}

/** The device's options: upload attendance logs only, in real time. */
const optionsFor = (device) =>
  [
    `GET OPTION FROM: ${device.serialNumber}`,
    `ATTLOGStamp=${device.attlogStamp || 'None'}`,
    'OPERLOGStamp=9999',
    'ATTPHOTOStamp=9999',
    'ErrorDelay=30',
    'Delay=10',
    'TransTimes=00:00;14:05',
    'TransInterval=1',
    'TransFlag=TransData AttLog',
    'Realtime=1',
    'Encrypt=None',
  ].join('\r\n') + '\r\n';

export function createDeviceRouter() {
  const iclock = Router();
  // Devices send plain text (sometimes without a content type).
  iclock.use(express.text({ type: () => true, limit: '2mb' }));

  const handshake = async (req, res) => {
    const device = await deviceOf(req, res);
    if (device) text(res, 200, optionsFor(device));
  };
  const upload = async (req, res) => {
    const device = await deviceOf(req, res);
    if (!device) return;
    // Not allowed (yet): refused, so the device keeps the punches and sends them again later.
    if (!device.allowed) return text(res, 403, 'ERROR: device not allowed');

    const table = String(req.query.table ?? '').toUpperCase();
    if (table !== 'ATTLOG') return text(res, 200, 'OK');

    const punches = parseAttendanceLines(typeof req.body === 'string' ? req.body : '');
    const { stored } = await recordPunches(device.serialNumber, punches);
    if (typeof req.query.Stamp === 'string' && /^\d{1,20}$/.test(req.query.Stamp)) {
      device.attlogStamp = req.query.Stamp;
      await device.save();
    }
    if (stored > 0) {
      logger.info(`Attendance device ${device.serialNumber}: ${stored} new punch${stored === 1 ? '' : 'es'}.`);
      publishChange(['attendance']); // open apps fetch the new punches and announce the live ones
    }
    text(res, 200, 'OK');
  };
  const acknowledge = async (req, res) => {
    if (await deviceOf(req, res)) text(res, 200, 'OK');
  };

  for (const suffix of ['', '.aspx']) {
    iclock.get(`/cdata${suffix}`, handshake);
    iclock.post(`/cdata${suffix}`, upload);
    iclock.get(`/getrequest${suffix}`, acknowledge);
    iclock.post(`/devicecmd${suffix}`, acknowledge);
  }
  // Anything else a device might call (newer firmware's extras): acknowledged, nothing stored.
  iclock.use((_req, res) => text(res, 200, 'OK'));
  // A failure here is answered in the device's terms (it retries later), not with the API's JSON.
  iclock.use((error, _req, res, _next) => {
    logger.error('Attendance device request failed', error);
    text(res, error?.status === 413 ? 413 : 500, 'ERROR');
  });
  return iclock;
}
