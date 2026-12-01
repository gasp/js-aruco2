import { Dictionary, type DictionaryDefinition } from '../../src/aruco';
import * as dictionaries from '../../src/dictionaries/index';

/** Every shipped dictionary definition, by name (including the built-in ARUCO). */
export const definitions: Record<string, DictionaryDefinition> = { ...dictionaries };

const prepared = new Map<string, Dictionary>();

/** A shared, prepared Dictionary per definition name. */
export function dictionary(name: string): Dictionary {
  let result = prepared.get(name);
  if (!result) {
    const definition = definitions[name];
    if (!definition) throw new Error(`unknown dictionary ${name}`);
    result = new Dictionary(definition);
    prepared.set(name, result);
  }
  return result;
}

/** Bits of a marker, in the format renderScene() expects. */
export const bitsFor = (name: string, id: number): string => dictionary(name).codeList[id];
