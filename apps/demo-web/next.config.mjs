import { config } from "dotenv";
import { fileURLToPath } from "node:url";

// One .env at the repo root for every service.
config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

/** @type {import('next').NextConfig} */
export default { reactStrictMode: true };
