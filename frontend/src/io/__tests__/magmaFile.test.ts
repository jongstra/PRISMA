import { describe, it, expect } from 'vitest';
import { parse } from 'yaml';
import { readYamlFile } from '../readYamlFile';
import { importSummary, magmaFileDomains, readMagmaFile, writeMagmaFile } from '../magmaFile';

describe('magmaFile', () => {
  it('reads a list of use cases, and explains what is wrong with other content', () => {
    expect(readMagmaFile([{ domain: 'mobile-attack', id: 'M-1' }])).toEqual([{ domain: 'mobile-attack', id: 'M-1' }]);
    expect(() => readMagmaFile({ a: 1 })).toThrow('The file does not contain a list of MaGMa use cases.');
    expect(() => readMagmaFile([1, 2])).toThrow('The file does not contain a list of MaGMa use cases.');
    expect(() => readMagmaFile([{ domain: 'unknown', id: 'X' }])).toThrow(
      'The file contains no use cases for a supported domain',
    );
    expect(() => readMagmaFile([{ domain: 'enterprise-attack', id: 'IN', permanent: true }])).toThrow(
      'no use cases for a supported domain',
    );
  });

  it('refuses to write an empty workspace, including one with only the built-in cases', () => {
    const permanent = {
      domain: 'enterprise-attack',
      level: 1,
      id: 'IN',
      uid: 'x',
      name: '',
      description: '',
      permanent: true,
    };
    expect(() => writeMagmaFile([])).toThrow('No use cases to save');
    expect(() => writeMagmaFile([permanent])).toThrow('No use cases to save');
  });

  it('lists the domains a file has use cases for, in the usual order, without the permanent IN and THR use cases', () => {
    const useCases = [
      { domain: 'ics-attack' },
      { domain: 'enterprise-attack' },
      { domain: 'mobile-attack', permanent: true },
    ];
    expect(magmaFileDomains(useCases)).toEqual(['enterprise-attack', 'ics-attack']);
  });

  it.each([100, 101, 1000])('reopens %i rules assigned the same parent in one edit', async (count) => {
    const parentIds = ['P'];
    const rows = Array.from({ length: count }, (_, i) => ({
      domain: 'enterprise-attack',
      level: 3,
      id: `R-${i}`,
      uid: String(i),
      name: '',
      description: '',
      parentIds,
    }));
    const file = new File([writeMagmaFile(rows)], 'rules.yaml');
    const reloaded = readMagmaFile(await readYamlFile(file));
    expect(reloaded.map((row) => [row.id, row.parentIds])).toEqual(rows.map((row) => [row.id, parentIds]));
  });

  it('preserves long indented lines and whitespace-only descriptions in the same file', async () => {
    const descriptions = [`  ${'unexpected network activity '.repeat(5)}ends here.\nReview the account.`, '   \n\t\n'];
    const rows = descriptions.map((description, i) => ({
      domain: 'enterprise-attack',
      level: 3,
      id: `R${i}`,
      uid: String(i),
      name: 'Rule',
      description,
    }));
    const saved = new File([writeMagmaFile(rows)], 'rules.yaml');
    expect(readMagmaFile(await readYamlFile(saved)).map((row) => row.description)).toEqual(descriptions);
  });

  it('writes use cases as YAML, leaving out values that are not a number', () => {
    const text = writeMagmaFile([
      {
        domain: 'enterprise-attack',
        level: 1,
        id: 'L1-1',
        uid: 'x',
        name: 'n',
        description: 'd',
        weight: 0,
        inImpact: 100,
        thrImpact: NaN,
      },
    ]);
    expect(text).not.toMatch(/nan/i);
    expect(parse(text)).toEqual([
      {
        domain: 'enterprise-attack',
        level: 1,
        id: 'L1-1',
        name: 'n',
        description: 'd',
        weight: 0,
        impact: 0,
        inImpact: 100,
      },
    ]);
  });

  it('keeps empty impacts distinct from explicit zeroes on reload', () => {
    const [risk] = parse(
      writeMagmaFile([
        {
          domain: 'enterprise-attack',
          level: 1,
          uid: 'u',
          id: 'A',
          name: '',
          description: '',
          inImpact: null,
          thrImpact: '',
          outImpact: 0,
        },
      ]),
    );
    expect(risk).not.toHaveProperty('inImpact');
    expect(risk).not.toHaveProperty('thrImpact');
    expect(risk.outImpact).toBe(0);
  });

  it('summarises an import: the number of use cases loaded, the ones that failed and why, and the warnings', () => {
    expect(importSummary({ imported: 14, failed: [], warnings: [] })).toEqual({
      text: 'Successful imports: 14. Failed imports: 0.',
      imported: 14,
      failed: [],
      warnings: [],
      problems: false,
    });
    expect(importSummary({ imported: 1, failed: ['A failed.', 'B failed.'], warnings: ['C is odd.'] })).toEqual({
      text: 'Successful imports: 1. Failed imports: 2.',
      imported: 1,
      failed: ['A failed.', 'B failed.'],
      warnings: ['C is odd.'],
      problems: true,
    });
  });
});
