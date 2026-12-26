/** Bundled into the test page. Exposes the public runtime API only. */
import * as runtime from '../../src/index.js';

Object.assign(globalThis, { cas: runtime });
