import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../.env') });
