import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { claimsOf, idOf, onlyRedirects, routeOf, routesOf, titleOf } from './screens';

describe('routeOf', () => {
  const appDir = path.join('repo', 'apps', 'x', 'app');
  const at = (...segments: string[]) => path.join(appDir, ...segments, 'page.tsx');

  it('reads the root page as /', () => {
    // Arrange & Act & Assert
    expect(routeOf(appDir, at())).toBe('/');
  });

  it('keeps dynamic segments as written', () => {
    // Arrange & Act & Assert
    expect(routeOf(appDir, at('blog', '[slug]'))).toBe('/blog/[slug]');
  });

  it('drops a route group', () => {
    // Arrange & Act & Assert
    expect(routeOf(appDir, at('[locale]', 'adult', '(household)', '[id]'))).toBe(
      '/[locale]/adult/[id]',
    );
  });

  it('reads an intercepting route in a slot as the route it intercepts', () => {
    // Arrange & Act & Assert
    expect(routeOf(appDir, at('report', '[id]', '@modal', '(.)compare', '[key]'))).toBe(
      '/report/[id]/compare/[key]',
    );
  });

  it('drops a deeper interception marker', () => {
    // Arrange & Act & Assert
    expect(routeOf(appDir, at('feed', '@modal', '(..)(..)photo', '[id]'))).toBe(
      '/feed/photo/[id]',
    );
  });
});

describe('claimsOf', () => {
  it('reads the routes a meta declares', () => {
    // Arrange & Act
    const source = "parameters: { screen: { routes: ['/blog', '/blog/page/[n]'] } },";

    // Assert
    expect(claimsOf(source)).toEqual(['/blog', '/blog/page/[n]']);
  });

  it('reads a declaration that names no route', () => {
    // Arrange & Act & Assert
    expect(claimsOf('parameters: { screen: { routes: [] } },')).toEqual([]);
  });

  it('answers null for a story that declares nothing', () => {
    // Arrange & Act & Assert
    expect(claimsOf("title: 'Screens/Blog/Home',")).toBeNull();
  });
});

describe('routesOf', () => {
  let appDir = '';

  afterEach(() => {
    rmSync(appDir, { recursive: true, force: true });
  });

  it('lists each served route once, and no private folder', () => {
    // Arrange
    appDir = mkdtempSync(path.join(tmpdir(), 'routes-'));
    for (const file of [
      'page.tsx',
      'about/page.mdx',
      'about/layout.tsx',
      '_screens/page.tsx',
      'set/[id]/page.tsx',
      '@modal/(.)set/[id]/page.tsx',
      'node_modules/x/page.js',
    ]) {
      mkdirSync(path.dirname(path.join(appDir, file)), { recursive: true });
      writeFileSync(path.join(appDir, file), '');
    }

    // Act
    const routes = routesOf(appDir);

    // Assert
    expect(routes.served).toEqual(['/', '/about', '/set/[id]']);
  });

  it('leaves a page that only redirects out of the drawn ones', () => {
    // Arrange
    appDir = mkdtempSync(path.join(tmpdir(), 'routes-'));
    mkdirSync(path.join(appDir, 'home'));
    writeFileSync(path.join(appDir, 'page.tsx'), "redirect('/home');");
    writeFileSync(path.join(appDir, 'home', 'page.tsx'), 'return <Home />;');

    // Act
    const routes = routesOf(appDir);

    // Assert
    expect(routes).toEqual({ served: ['/', '/home'], drawn: ['/home'] });
  });
});

describe('onlyRedirects', () => {
  it.each([
    ['export default function P() {\n  redirect(`/es`);\n}', true],
    ["if (!ok) redirect('/');\n  return (\n    <Page />\n  );", false],
    ["if (!ok) redirect('/');\n  return <Page />;", false],
    ['return <Page />;', false],
  ])('reads %j', (source, expected) => {
    // Arrange & Act
    const redirects = onlyRedirects(source);

    // Assert
    expect(redirects).toBe(expected);
  });
});

describe('titleOf', () => {
  it.each([
    ["const meta = {\n  title: 'Screens/Web/Home',\n};", 'Screens/Web/Home'],
    ['const meta = {};', ''],
  ])('reads %j', (source, expected) => {
    // Arrange & Act
    const title = titleOf(source);

    // Assert
    expect(title).toBe(expected);
  });
});

describe('idOf', () => {
  it('slugs a title the way the story id starts', () => {
    // Arrange & Act
    const id = idOf('Screens/Visual diff/Home');

    // Assert
    expect(id).toBe('screens-visual-diff-home');
  });
});
