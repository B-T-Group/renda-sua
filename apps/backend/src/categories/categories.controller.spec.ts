import { HttpException, HttpStatus } from '@nestjs/common';
import { CategoriesController } from './categories.controller';

describe('CategoriesController', () => {
  const categoriesService = {
    getCategoryById: jest.fn(),
    getAllCategories: jest.fn(),
    createCategory: jest.fn(),
    updateCategory: jest.fn(),
    deleteCategory: jest.fn(),
  };

  let controller: CategoriesController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new CategoriesController(categoriesService as any);
  });

  it('rejects a non-integer category id with HTTP 400 before Hasura', async () => {
    await expect(controller.getCategoryById('not-an-id')).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
    });
    expect(categoriesService.getCategoryById).not.toHaveBeenCalled();
  });

  it('loads a category when the id is an integer', async () => {
    categoriesService.getCategoryById.mockResolvedValue({
      id: 12,
      name: 'Electronics',
    });

    await expect(controller.getCategoryById('12')).resolves.toEqual({
      success: true,
      data: { id: 12, name: 'Electronics' },
      message: 'Category retrieved successfully',
    });
    expect(categoriesService.getCategoryById).toHaveBeenCalledWith(12);
  });

  it('returns 404 when the category does not exist', async () => {
    categoriesService.getCategoryById.mockResolvedValue(null);

    try {
      await controller.getCategoryById('99');
      fail('expected throw');
    } catch (error: any) {
      expect(error).toBeInstanceOf(HttpException);
      expect(error.getStatus()).toBe(HttpStatus.NOT_FOUND);
    }
  });
});
