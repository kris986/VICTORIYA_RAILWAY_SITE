import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const projectDir = fileURLToPath(new URL('../', import.meta.url));
const serverPath = fileURLToPath(new URL('../server.mjs', import.meta.url));
const seoTitle = 'Консультация таролога онлайн и расклады Таро — Виктория';
const seoDescription = 'Консультации таролога Виктории: расклады Таро на любовь, отношения, работу и жизненные ситуации. Нумерология и Матрица Судьбы. Запись онлайн.';

function assertSeoMetadata(html) {
  assert.equal((html.match(/<title>/g) || []).length, 1);
  assert.ok(html.includes(`<title>${seoTitle}</title>`), 'Expected the approved page title');
  assert.equal((html.match(/name="description"/g) || []).length, 1);
  assert.ok(html.includes(`<meta name="description" content="${seoDescription}">`), 'Expected the approved description without prices or duration');
  assert.equal((html.match(/property="og:title"/g) || []).length, 1);
  assert.equal((html.match(/property="og:description"/g) || []).length, 1);
  assert.ok(html.includes(`<meta property="og:title" content="${seoTitle}">`), 'Open Graph title must match the page title');
  assert.ok(html.includes(`<meta property="og:description" content="${seoDescription}">`), 'Open Graph description must match the page description');
  assert.ok(html.includes('<meta property="og:image:alt" content="Карты Таро. Виктория: консультации Таро онлайн, нумерология и Матрица Судьбы.">'), 'Expected the approved Open Graph image description');
}

async function freePort() {
  const probe = createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

async function withServer(variables, inspect) {
  const port = await freePort();
  const child = spawn(process.execPath, [serverPath], {
    cwd: projectDir,
    env: { ...process.env, INDEXING_ENABLED: 'false', PUBLIC_SITE_URL: '', TELEGRAM_URL: '', INSTAGRAM_URL: '', ...variables, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let errorOutput = '';
  child.stderr.on('data', chunk => { errorOutput += chunk; });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Server did not start: ${errorOutput}`)), 5000);
    child.stdout.on('data', chunk => {
      if (String(chunk).includes('ready on port')) {
        clearTimeout(timeout);
        resolve();
      }
    });
    child.once('exit', code => {
      clearTimeout(timeout);
      reject(new Error(`Server exited with ${code}: ${errorOutput}`));
    });
  });

  try {
    await inspect(`http://127.0.0.1:${port}`);
  } finally {
    child.kill('SIGTERM');
  }
}

test('pre-launch mode keeps the page out of the index and has no sitemap', async () => {
  await withServer({}, async base => {
    const page = await fetch(base);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /content="noindex,nofollow"/);
    assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
    assert.match(html, /rel="canonical" href="https:\/\/www\.vektortaro\.com\/"/);
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.match(html, /<h1 id="hero-title" class="eyebrow">[\s\S]*?Виктория · консультация таролога онлайн<\/h1>/);
    assert.match(html, /<p class="hero-slogan">Посмотреть на ситуацию <em>с другой стороны\.<\/em><\/p>/);
    assertSeoMetadata(html);
    assert.match(html, /<meta property="og:type" content="website">/);
    assert.match(html, /<meta property="og:locale" content="ru_RU">/);
    assert.match(html, /<meta property="og:url" content="https:\/\/www\.vektortaro\.com\/">/);
    assert.equal((html.match(/property="og:image"/g) || []).length, 1);
    assert.match(html, /<meta property="og:image" content="https:\/\/www\.vektortaro\.com\/og-cover\.png">/);
    assert.match(html, /href="https:\/\/t\.me\/viktoria_tarotreader"/);
    assert.equal((html.match(/href="https:\/\/www\.instagram\.com\/viktoria_tarotreader"/g) || []).length, 2);
    assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow');

    const robots = await (await fetch(`${base}/robots.txt`)).text();
    assert.match(robots, /Allow: \/\n/);
    assert.doesNotMatch(robots, /Sitemap:/);
    assert.equal((await fetch(`${base}/sitemap.xml`)).status, 404);
  });
});

test('launch mode serves configured contacts, canonical URL and sitemap', async () => {
  await withServer({
    INDEXING_ENABLED: 'true',
    PUBLIC_SITE_URL: 'https://www.vektortaro.com/',
    TELEGRAM_URL: 'https://t.me/new_profile',
    INSTAGRAM_URL: 'https://t.me/new_bot'
  }, async base => {
    const page = await fetch(base);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.match(html, /content="index,follow"/);
    assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
    assert.match(html, /rel="canonical" href="https:\/\/www\.vektortaro\.com\/"/);
    assertSeoMetadata(html);
    assert.match(html, /rel="icon" type="image\/png" sizes="64x64" href="favicon-64\.png"/);
    assert.match(html, /href="https:\/\/t\.me\/new_profile" data-contact="telegram" target="_blank"/);
    assert.equal((html.match(/href="https:\/\/t\.me\/new_bot" data-contact="instagram"/g) || []).length, 1);
    assert.match(html, /href="https:\/\/www\.instagram\.com\/viktoria_tarotreader" target="_blank" rel="noopener noreferrer" aria-label="Instagram Виктории/);
    assert.equal(page.headers.get('x-robots-tag'), null);

    const favicon = await fetch(`${base}/favicon-64.png`);
    assert.equal(favicon.status, 200);
    assert.equal(favicon.headers.get('content-type'), 'image/png');

    const cover = await fetch(`${base}/og-cover.png`);
    assert.equal(cover.status, 200);
    assert.equal(cover.headers.get('content-type'), 'image/png');

    const robots = await (await fetch(`${base}/robots.txt`)).text();
    assert.match(robots, /Sitemap: https:\/\/www\.vektortaro\.com\/sitemap\.xml/);
    const sitemap = await fetch(`${base}/sitemap.xml`);
    assert.equal(sitemap.status, 200);
    assert.match(await sitemap.text(), /<loc>https:\/\/www\.vektortaro\.com\/<\/loc>/);
  });
});

test('approved SEO headings, FAQ and image descriptions are present on the served page', async () => {
  await withServer({ INDEXING_ENABLED: 'true', PUBLIC_SITE_URL: 'https://www.vektortaro.com/' }, async base => {
    const response = await fetch(base);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.match(html, /<h1 id="hero-title" class="eyebrow">[\s\S]*?Виктория · консультация таролога онлайн<\/h1>/);

    const expectedHeadings = [
      ['requests-title', 'С какими вопросами приходят к тарологу'],
      ['about-title', 'Я Виктория, таролог'],
      ['services-title', 'Таро и нумерология: услуги и стоимость'],
      ['how-title', 'Как записаться на консультацию Таро'],
      ['faq-title', 'Частые вопросы о консультациях Таро и нумерологии']
    ];
    for (const [id, heading] of expectedHeadings) {
      assert.ok(html.includes(`<h2 id="${id}">${heading}</h2>`), `Missing heading: ${id}`);
    }
    assert.ok(html.includes('<h3>Онлайн-консультация Таро</h3>'));
    assert.ok(html.includes('<h3>Нумерология</h3>'));
    assert.ok(html.includes('<h3>Матрица Судьбы</h3>'));
    assert.ok(html.includes('Расклад на картах Таро с пояснениями по вашему вопросу.'));

    const approvedCopy = [
      'Более пяти лет я работаю с картами Таро. На консультации мы разбираем ваш вопрос и смотрим, какие у вас есть варианты. Решение остаётся за вами.',
      'Можно обратиться с конкретным вопросом или описать ситуацию, в которой пока трудно разобраться.',
      'Перед раскладом я уточняю ваш вопрос. Во время консультации объясняю значение карт и то, как они связаны с вашей ситуацией.',
      'Я работаю с разными колодами, чаще всего с Марсельским Таро. Ещё провожу разборы по нумерологии и методу «Матрица Судьбы».',
      'Сначала мы уточняем ваш вопрос. Можно созвониться по аудио или видео. Если вам удобнее, я отправлю фото или видео расклада с голосовым объяснением.',
      'Консультация стоит 25 € и обычно длится 30–45 минут. Продолжительность зависит от количества вопросов.',
      'Можно обратиться с вопросами о любви и отношениях, работе, выборе профессии, переезде или понимании себя.',
      'Да. Фото расклада с описанием стоит 5 €.'
    ];
    for (const copy of approvedCopy) {
      assert.ok(html.includes(`<p>${copy}</p>`) || html.includes(`<p class="hero-lead">${copy}</p>`), `Missing approved text: ${copy}`);
    }

    const questions = [
      'Как проходит расклад Таро онлайн?',
      'Чем отличается гадание на картах Таро от консультации таролога?',
      'Сколько стоит консультация таролога?',
      'Какие вопросы можно задать тарологу?',
      'Можно ли заказать расклад Таро на один вопрос?',
      'Какие данные нужны для нумерологии?'
    ];
    assert.equal((html.match(/<details>/g) || []).length, questions.length);
    for (const question of questions) {
      assert.ok(html.includes(`<details><summary>${question}`), `Missing FAQ: ${question}`);
    }
    assert.ok(html.includes('Консультация стоит 25 € и обычно длится 30–45 минут.'));
    assert.ok(html.includes('Да. Фото расклада с описанием стоит 5 €.'));
    const fortuneTellingFaq = (html.match(/<details>[\s\S]*?<\/details>/g) || [])
      .filter(details => details.includes('<summary>Чем отличается гадание на картах Таро от консультации таролога?'));
    assert.equal(fortuneTellingFaq.length, 1);
    assert.ok(fortuneTellingFaq[0].includes('<p>Гаданием часто называют расклад на картах Таро. На консультации мы сначала обсуждаем ваш вопрос, затем я делаю расклад и объясняю карты. Что делать дальше, решаете вы.</p>'));

    const images = [
      ['assets/tarot-world-v2.jpg', 'Карта Таро с изображением Земли', 'Символика карт Таро'],
      ['assets/tarot-wheel-v2.jpg', 'Карта Таро с золотым колесом и фазами Луны', 'Символы старших арканов Таро'],
      ['assets/tarot-empress-v2.jpg', 'Карта Таро с изображением женщины на троне', 'Иллюстрация старшего аркана Таро'],
      ['assets/viktoria-photo-source.png', 'Таролог Виктория с картами для расклада Таро', 'Расклад Таро с тарологом Викторией']
    ];
    const imageTags = html.match(/<img\b[^>]*>/g) || [];
    for (const [src, alt, title] of images) {
      const tags = imageTags.filter(tag => tag.includes(`src="${src}"`));
      assert.equal(tags.length, 1, `Expected one image: ${src}`);
      assert.ok(tags[0].includes(`alt="${alt}"`), `Missing alt: ${src}`);
      assert.ok(tags[0].includes(`title="${title}"`), `Missing title: ${src}`);
      assert.equal((await fetch(`${base}/${src}`, { method: 'HEAD' })).status, 200, `Image is not served: ${src}`);
    }
  });
});
