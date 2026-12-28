import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { BlogService } from './blog.service';

@ApiTags('blog')
@Controller('blog')
export class BlogController {
  constructor(private readonly blogService: BlogService) {}

  @Public()
  @Get('articles')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ summary: 'List published blog articles' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiResponse({ status: 200, description: 'Published articles, newest first' })
  async listArticles(
    @Query('limit') limit?: string,
    @Query('offset') offset?: string
  ) {
    const data = await this.blogService.listArticles(
      limit ? Number(limit) : undefined,
      Math.max(0, Number(offset) || 0)
    );
    return { success: true, data, message: 'OK' };
  }

  @Public()
  @Get('articles/:slug')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ summary: 'Get one published blog article' })
  @ApiResponse({ status: 200, description: 'Article with sanitized HTML' })
  @ApiResponse({ status: 404, description: 'Article not found' })
  async getArticle(@Param('slug') slug: string) {
    const article = await this.blogService.getArticle(slug);
    if (!article) {
      throw new NotFoundException('Article not found');
    }
    return { success: true, data: { article }, message: 'OK' };
  }

  @Public()
  @Get('sitemap.xml')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=120')
  @ApiOperation({ summary: 'Sitemap of the blog index and every article' })
  @ApiResponse({ status: 200, description: 'XML sitemap' })
  async sitemap() {
    return this.blogService.buildSitemapXml();
  }
}
