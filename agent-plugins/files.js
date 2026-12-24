/** Reads files of a package without ever leaving its folder. */

import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { AgentPluginError } from './errors.js';

const MAX_FILE_BYTES = 1024 * 1024;

export function isInside(root, path) {
  const rest = relative(root, path);
  return rest === '' || (rest !== '..' && !rest.startsWith(`..${sep}`) && !isAbsolute(rest));
}

/** The real path of a package file, or an error when it leaves the package. */
export function inside(root, path) {
  const real = realpathSync(resolve(root, path));
  if (!isInside(root, real)) throw new AgentPluginError('outside_package', `${path} points outside the plugin folder.`);
  return real;
}

export function readPackageFile(root, path) {
  const real = inside(root, path);
  const stats = statSync(real);
  if (!stats.isFile()) throw new AgentPluginError('invalid_file', `${path} is not a file.`);
  if (stats.size > MAX_FILE_BYTES) throw new AgentPluginError('invalid_file', `${path} is larger than 1 MB.`);
  return readFileSync(real, 'utf8');
}

/** Whether `folder` holds an entry with exactly this name, also where the disk ignores case. */
export const exists = (folder, name) => {
  try {
    return readdirSync(folder).includes(name);
  } catch {
    return false;
  }
};
