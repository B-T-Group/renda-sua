import { HttpStatus } from '@nestjs/common';
import { SubcategoriesController } from './subcategories.controller';

describe('SubcategoriesController', () => {
  const subcategoriesService = {
    getSubcategoryById: jest.fn(),
    getAllSubcategories: jest.fn(),
    createSubcategory: jest.fn(),
    updateSubcategory: jest.fn(),
    deleteSubcategory: jest.fn(),
  };

  let controller: SubcategoriesController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new SubcategoriesController(subcategoriesService as any);
  });

  it('rejects a non-integer subcategory id with HTTP 400 before Hasura', async () => {
    await expect(
      controller.getSubcategoryById('not-an-id')
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
    });
    expect(subcategoriesService.getSubcategoryById).not.toHaveBeenCalled();
  });

  it('loads a subcategory when the id is an integer', async () => {
    subcategoriesService.getSubcategoryById.mockResolvedValue({
      id: 7,
      name: 'Phones',
    });

    await expect(controller.getSubcategoryById('7')).resolves.toEqual({
      success: true,
      data: { id: 7, name: 'Phones' },
      message: 'Subcategory retrieved successfully',
    });
    expect(subcategoriesService.getSubcategoryById).toHaveBeenCalledWith(7);
  });
});
