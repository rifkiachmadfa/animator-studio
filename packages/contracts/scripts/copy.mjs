import { cpSync } from 'node:fs';
for (const file of ['validators.js', 'validators.d.ts']) cpSync(`src/generated/${file}`, `dist/generated/${file}`);
