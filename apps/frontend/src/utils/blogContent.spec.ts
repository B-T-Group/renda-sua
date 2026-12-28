import { prepareArticleHtml, stringifyJsonLd, withCanonicalJsonLd } from './blogContent';

describe('prepareArticleHtml', () => {
  it('places the table of contents after key takeaways and skips faq', () => {
    const prepared = prepareArticleHtml(
      '<h2>Key takeaways</h2><ul><li>One</li></ul><h2 id="start">Start</h2><p>Body</p><h2 id="faq">FAQ</h2><script>bad()</script>'
    );
    expect(prepared.beforeHtml).toContain('Key takeaways');
    expect(prepared.beforeHtml).toContain('<ul>');
    expect(prepared.afterHtml).toContain('id="start"');
    expect(prepared.toc).toEqual([{ id: 'start', text: 'Start' }]);
    expect(prepared.afterHtml).not.toContain('script');
  });

  it('escapes JSON-LD angle brackets', () => {
    expect(stringifyJsonLd({ name: '<b>' })).toContain('\\u003cb>');
    expect(withCanonicalJsonLd({ '@type': 'Article' }, 'https://rendasua.com/blog/a')).toMatchObject({
      url: 'https://rendasua.com/blog/a',
      mainEntityOfPage: 'https://rendasua.com/blog/a',
    });
  });
});
