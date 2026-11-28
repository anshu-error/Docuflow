import { z } from 'zod';

export const createFolderSchema = z.object({
  name: z.string().trim().min(1).max(80),
  parentId: z.string().uuid().optional(),
});

export const documentIdSchema = z.string().uuid();
