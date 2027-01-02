import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateUrlImportItemsDto,
  EnrichUrlImportDto,
} from './url-import.dto';

class SelectionCase {
  candidateIds!: string[];
}

describe('URL import product selection limits', () => {
  it.each(['create', 'enrich'])(
    'accepts 40 selected products and rejects 41 for %s',
    async (kind) => {
      for (const count of [40, 41]) {
        const payload: Record<string, unknown> = {
          candidateIds: Array.from({ length: count }, (_, i) => 'cand-' + i),
        };
        let instance: SelectionCase;
        if (kind === 'enrich') {
          payload.language = 'en';
          instance = plainToInstance(EnrichUrlImportDto, payload);
        } else {
          instance = plainToInstance(CreateUrlImportItemsDto, payload);
        }
        const errors = await validate(instance, {
          whitelist: true,
          forbidNonWhitelisted: true,
        });
        expect(errors).toHaveLength(count === 40 ? 0 : 1);
      }
    }
  );
});
