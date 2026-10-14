import express, { Router } from 'express';
import { publishChange } from '../lib/changeFeed.js';
import { logger } from '../lib/logger.js';
import {
  acceptedPunches,
  countDownloaded,
  noteDeviceName,
  parseAttendanceLines,
  recordCommandResults,
  recordPunches,
  takeCommands,
  touchDevice,
} from '../services/attendanceService.js';

/**
 * The endpoints attendance devices call: ZKTeco's ADMS / "PUSH" protocol (also used by many
 * compatible brands). On the device: Menu › Comm. › Cloud Server Setting — server address = this
 * computer's IP, port = the API's port (5000), HTTPS off. Mounted at /iclock, outside /api: devices
 * can't sign in, so instead each device must be connected on Settings › Biometric devices
 * before its punches are accepted (see AttendanceDevice).
 *
 *   GET  /iclock/cdata?SN=…            handshake: the device asks for its options
 *   POST /iclock/cdata?SN=…&table=ATTLOG&Stamp=…   punches, one per line
 *   GET  /iclock/getrequest?SN=…       "any commands for me?" (polled every few seconds): the
 *                                      queued ones as "C:<id>:<command>" lines, else OK
 *   POST /iclock/devicecmd?SN=…        results of commands ("ID=1&Return=0&CMD=DATA"): recorded
 *   POST /iclock/cdata?SN=…&table=options  what it says about itself: its Device Name kept
 *
 * A device's name: the one it reports (its options upload, or its answer to the INFO it's asked
 * once connected), unless it's renamed on Settings › Biometric devices.
 *
 * Connected, a device's live scans are received as they're made; the backlog it sends on
 * connecting isn't taken in (acceptedPunches). Earlier punches come only from Download data — the
 * only command ever sent, asking the device to send them again; nothing on it is ever changed or
 * deleted.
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
  const { device, created, confirmed } = await touchDevice(serial, req.ip ?? '');
  // Configuration lists a new device, and its Connect dialog waits for the first check-in.
  if (created || confirmed) publishChange(['attendanceDevices']);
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
    'PushOptionsFlag=1', // newer firmware then uploads its options, its Device Name among them
  ].join('\r\n') + '\r\n';

export function createDeviceRouter() {
  const iclock = Router();
  // Devices send plain text (sometimes without a content type).
  iclock.use(express.text({ type: () => true, limit: '2mb' }));

  const handshake = async (req, res) => {
    const device = await deviceOf(req, res);
    if (device) text(res, 200, optionsFor(device));
  };
  const commands = async (req, res) => {
    const device = await deviceOf(req, res);
    if (!device) return;
    const lines = await takeCommands(device);
    if (lines) publishChange(['attendanceDevices']); // Configuration shows the request as sent
    text(res, 200, lines ?? 'OK');
  };
  const commandResults = async (req, res) => {
    const device = await deviceOf(req, res);
    if (!device) return;
    const body = typeof req.body === 'string' ? req.body : '';
    const answered = await recordCommandResults(device, body);
    const named = await noteDeviceName(device, body); // INFO's answer
    if (answered || named) publishChange(['attendanceDevices']);
    text(res, 200, 'OK');
  };
  const upload = async (req, res) => {
    const device = await deviceOf(req, res);
    if (!device) return;
    const table = String(req.query.table ?? '').toUpperCase();
    // What it says about itself: only its Device Name is kept.
    if (table === 'OPTIONS') {
      if (await noteDeviceName(device, typeof req.body === 'string' ? req.body : '')) publishChange(['attendanceDevices']);
      return text(res, 200, 'OK');
    }
    // Not connected: refused (the device keeps the punches; Download data can get them later).
    if (!device.allowed) return text(res, 403, 'ERROR: device not connected');

    if (table !== 'ATTLOG') return text(res, 200, 'OK');

    const sent = parseAttendanceLines(typeof req.body === 'string' ? req.body : '');
    const punches = acceptedPunches(device, sent);
    const { stored, inserted } = await recordPunches(device.serialNumber, punches);
    const downloading = countDownloaded(device, punches, inserted);
    const stamped = typeof req.query.Stamp === 'string' && /^\d{1,20}$/.test(req.query.Stamp);
    if (stamped) device.attlogStamp = req.query.Stamp;
    if (downloading || stamped) await device.save();

    if (sent.length > punches.length) {
      const skipped = sent.length - punches.length;
      logger.info(`Attendance device ${device.serialNumber}: ${skipped} punch${skipped === 1 ? '' : 'es'} from before it was connected not taken in (Download data gets those).`);
    }
    if (stored > 0) {
      logger.info(`Attendance device ${device.serialNumber}: ${stored} new punch${stored === 1 ? '' : 'es'}.`);
      publishChange(['attendance']); // open apps fetch the new punches and announce the live ones
    }
    if (downloading) publishChange(['attendanceDevices']); // the Download data dialog's progress
    text(res, 200, 'OK');
  };
  for (const suffix of ['', '.aspx']) {
    iclock.get(`/cdata${suffix}`, handshake);
    iclock.post(`/cdata${suffix}`, upload);
    iclock.get(`/getrequest${suffix}`, commands);
    iclock.post(`/devicecmd${suffix}`, commandResults);
  }
  // Anything else a device might call (newer firmware's extras): acknowledged, nothing stored —
  // but logged, so a device that answers on another endpoint shows up in the server's output.
  iclock.use((req, res) => {
    const body = typeof req.body === 'string' ? req.body : '';
    logger.info(`Attendance device request not handled: ${req.method} ${req.path} (SN ${req.query.SN ?? '?'}, ${body.length} bytes)${body ? `: ${body.slice(0, 120).replace(/\s+/g, ' ')}` : ''}`);
    text(res, 200, 'OK');
  });
  // A failure here is answered in the device's terms (it retries later), not with the API's JSON.
  iclock.use((error, _req, res, _next) => {
    logger.error('Attendance device request failed', error);
    text(res, error?.status === 413 ? 413 : 500, 'ERROR');
  });
  return iclock;
}
