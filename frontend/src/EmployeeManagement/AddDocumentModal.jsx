import { useState } from 'react';
import { Button, FileInput, Group, Stack, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import { PaperclipIcon } from '../ShiftCodeManager/Icons';
import { MAX_ATTACHMENT_BYTES, fileNamedAfter, formatFileSize } from './employeeUtils';

const ACCEPT = 'image/*,.pdf';
const MAX_NAME_LENGTH = 100;

/**
 * "Add document" for an employee's additional documents: a name (required, and not one already
 * used on this employee) and the file. The name is fixed once added, and the file is renamed
 * after it (see fileNamedAfter), so `onAdd` receives { label, file } with file.name matching.
 */
export default function AddDocumentModal({ opened, existingNames, onAdd, onClose }) {
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={<Text fw={600}>Add document</Text>}
      centered
      radius="lg"
    >
      {opened && <AddDocumentForm existingNames={existingNames} onAdd={onAdd} onCancel={onClose} />}
    </Modal>
  );
}

function AddDocumentForm({ existingNames, onAdd, onCancel }) {
  const [name, setName] = useState('');
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});

  const submit = (event) => {
    event.preventDefault();
    // This dialog is opened from inside the employee form: without this, React would carry the
    // submit up to that form too (through the portal) and save the employee.
    event.stopPropagation();
    const label = name.trim();
    const found = {};
    if (!label) found.name = 'Give the document a name';
    else if (label.length > MAX_NAME_LENGTH) found.name = `Keep it under ${MAX_NAME_LENGTH} characters`;
    else if (existingNames.some((n) => n.trim().toLowerCase() === label.toLowerCase())) {
      found.name = 'This employee already has a document with this name';
    }
    if (!file) found.file = 'Choose the file to attach';
    else if (file.size > MAX_ATTACHMENT_BYTES) found.file = `Files can be up to ${formatFileSize(MAX_ATTACHMENT_BYTES)}`;
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    onAdd({ label, file: fileNamedAfter(file, label) });
  };

  return (
    <form onSubmit={submit} noValidate>
      <Stack gap="md">
        <TextInput
          label="Document name"
          description="Also the file's name. It can't be changed later."
          placeholder="e.g. NBI Clearance"
          variant="filled"
          data-autofocus
          required
          value={name}
          error={errors.name}
          onChange={(e) => setName(e.currentTarget.value)}
        />
        <FileInput
          label="File"
          description={`An image or PDF, up to ${formatFileSize(MAX_ATTACHMENT_BYTES)}`}
          placeholder="Choose a file"
          variant="filled"
          accept={ACCEPT}
          leftSection={<PaperclipIcon width={14} height={14} />}
          clearable
          required
          value={file}
          error={errors.file}
          onChange={setFile}
        />
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit">Add document</Button>
        </Group>
      </Stack>
    </form>
  );
}
