import { describe, it, expect } from 'vitest';
import { isYamlFile, readYamlFile } from '../readYamlFile';

describe('readYamlFile', () => {
  it('recognises a YAML file by its type or its extension', () => {
    expect(isYamlFile(new File([''], 'data.yaml'))).toBe(true);
    expect(isYamlFile(new File([''], 'DATA.YML'))).toBe(true);
    expect(isYamlFile(new File([''], 'data', { type: 'application/x-yaml' }))).toBe(true);
    expect(isYamlFile(new File([''], 'notes.txt', { type: 'text/plain' }))).toBe(false);
  });

  it('rejects invalid UTF-8 before distinct IDs can collapse to the same replacement character', async () => {
    const file = new File(['id: caf', new Uint8Array([0xe9])], 'rules.yaml');
    await expect(readYamlFile(file)).rejects.toThrow('UTF-8');
  });

  it('reads the YAML in a file, and explains when it is not valid YAML', async () => {
    expect(await readYamlFile(new File(['a: 1\nb: [2, 3]'], 'data.yaml'))).toEqual({ a: 1, b: [2, 3] });
    await expect(readYamlFile(new File(['a: [oops'], 'data.yaml'))).rejects.toThrow('The file is not valid YAML: ');
  });
});
