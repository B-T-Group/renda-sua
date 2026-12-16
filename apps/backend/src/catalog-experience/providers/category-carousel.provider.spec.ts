import { Test, TestingModule } from '@nestjs/testing';
import { FOOD_CATEGORY_NAME } from '../../food/food.constants';
import { CategoryCarouselProvider } from './category-carousel.provider';
import { HasuraSystemService } from '../../hasura/hasura-system.service';
import type { CatalogExperienceContext } from '../catalog-experience.types';

describe('CategoryCarouselProvider', () => {
  let provider: CategoryCarouselProvider;
  let hasuraSystemService: jest.Mocked<HasuraSystemService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoryCarouselProvider,
        {
          provide: HasuraSystemService,
          useValue: {
            executeQuery: jest.fn(),
          },
        },
      ],
    }).compile();

    provider = module.get<CategoryCarouselProvider>(CategoryCarouselProvider);
    hasuraSystemService = module.get(HasuraSystemService);
  });

  describe('F-M7: category counts include only approved items', () => {
    it('should filter items_aggregate by moderation_status approved', async () => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        item_categories: [
          {
            id: 1,
            name: 'Electronics',
            image_url: 'electronics.jpg',
            item_sub_categories: [
              { items_aggregate: { aggregate: { count: 10 } } },
            ],
          },
        ],
      });

      const context = {
        country: 'TG',
        state: null,
        language: 'en' as const,
        layout: 'discovery' as const,
        isReturning: false,
        userId: null,
        surface: 'all' as const,
      };

      await provider.build(context);

      const query = hasuraSystemService.executeQuery.mock.calls[0][0];
      expect(query).toContain('moderation_status: { _eq: "approved" }');
    });
  });

  describe('shop, food, and export surfaces', () => {
    const paddedFood = `  ${FOOD_CATEGORY_NAME}  `;

    function context(surface: CatalogExperienceContext['surface']): CatalogExperienceContext {
      return {
        country: 'CM',
        language: 'en',
        layout: 'discovery',
        isReturning: false,
        surface,
      };
    }

    function names(surface: CatalogExperienceContext['surface']) {
      return provider.build(context(surface)).then((module) =>
        module?.type === 'CATEGORY_CAROUSEL'
          ? module.items.map((tile) => tile.name)
          : null
      );
    }

    beforeEach(() => {
      hasuraSystemService.executeQuery.mockResolvedValue({
        item_categories: [
          {
            id: 1,
            name: 'Electronics',
            item_sub_categories: [{ items_aggregate: { aggregate: { count: 4 } } }],
          },
          {
            id: 2,
            name: paddedFood,
            item_sub_categories: [{ items_aggregate: { aggregate: { count: 3 } } }],
          },
          {
            id: 3,
            name: 'Restaurant',
            item_sub_categories: [{ items_aggregate: { aggregate: { count: 2 } } }],
          },
          {
            id: 4,
            name: 'Empty',
            item_sub_categories: [{ items_aggregate: { aggregate: { count: 0 } } }],
          },
        ],
      });
    });

    it('drops a padded food category from shop and keeps a near miss', async () => {
      await expect(names('all')).resolves.toEqual(['Electronics', 'Restaurant']);
    });

    it('keeps only the food category on the food surface', async () => {
      await expect(names('food')).resolves.toEqual([paddedFood]);
    });

    it('drops the food category from exports', async () => {
      await expect(names('export')).resolves.toEqual(['Electronics', 'Restaurant']);
    });
  });
});
