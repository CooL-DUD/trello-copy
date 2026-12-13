import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

// Adds `.openapi()` to all Zod schemas so they double as API documentation.
extendZodWithOpenApi(z);

export { z };
