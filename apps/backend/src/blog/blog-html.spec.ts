import { escapeXml, sanitizeArticleHtml } from './blog-html';

describe('sanitizeArticleHtml', () => {
  it('keeps heading ids and drops scripts, styles, and javascript links', () => {
    const html = sanitizeArticleHtml(
      '<h2 id="intro">Intro</h2><script>alert(1)</script><p style="color:red" onclick="x()">Hi</p><a href="javascript:alert(1)">bad</a><a href="https://rendasua.com">ok</a>'
    );
    expect(html).toContain('<h2 id="intro">Intro</h2>');
    expect(html).not.toContain('script');
    expect(html).not.toContain('onclick');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('https://rendasua.com');
  });

  it('escapes sitemap text', () => {
    expect(escapeXml('a&b<c>"\'')).toBe('a&amp;b&lt;c&gt;&quot;&apos;');
  });
});
