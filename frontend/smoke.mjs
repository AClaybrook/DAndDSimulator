// Smoke test: every page loads and its main controls work in a real browser, without page errors or failed API calls.
// Needs the app running: `uv run python -m api` (from the repository root), then `npm run smoke` (SMOKE_URL to point elsewhere)
import { chromium } from 'playwright'

const base = process.env.SMOKE_URL ?? 'http://localhost:8000'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } })
const problems = []
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`))
page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`))
page.on('response', (r) => r.url().includes('/api/') && r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`))

async function step(name, action) {
  const before = problems.length
  try {
    await action()
    console.log(`${problems.length > before ? 'FAIL' : 'ok  '} ${name}`)
  } catch (e) {
    problems.push(`${name}: ${e.message.split('\n')[0]}`)
    console.log(`FAIL ${name}`)
  }
}
const visible = (locator) => locator.first().waitFor({ state: 'visible', timeout: 30000 })

const damage = (name) => page.getByLabel(name, { exact: true }).locator('.numeric').first()

await step('Builds: add picks to the party', async () => {
  await page.goto(`${base}/#/builds`)
  for (const name of ['The Godblade', 'Arcane Deadeye', 'Fire Sorcerer (Scorching Ray)']) {
    await page.getByLabel(name, { exact: true }).getByRole('button', { name: 'Add' }).click()
  }
  await visible(page.getByText('In your party'))
  await visible(page.getByText(/\d+ clashes/))
})
await step('Builds: styles, no clashes and details', async () => {
  await page.getByText('Two-handed', { exact: true }).first().click()
  if (!page.url().includes('style=Two-handed')) throw new Error(`filters not in the URL: ${page.url()}`)
  await page.getByLabel('No clashes with my party').check({ force: true })
  await page.getByText(/^\d+ clash(es)?$/).first().waitFor({ state: 'hidden', timeout: 15000 })
  await page.getByRole('button', { name: 'Clear' }).click()
  await page.getByLabel('Hexwing Phantom', { exact: true }).click()
  await visible(page.getByText('Gear by act'))
  await page.keyboard.press('Escape')
})
let shown = ''
await step('Builds: Honour Mode changes the damage', async () => {
  const card = damage('The Godblade')
  shown = await card.innerText()
  await page.getByText('Tactician', { exact: true }).click()
  await page.waitForFunction((was) => document.querySelector('[aria-label="The Godblade"] .numeric').textContent !== was, shown, { timeout: 15000 })
  await page.getByText('Honour', { exact: true }).click()
  await page.waitForFunction((was) => document.querySelector('[aria-label="The Godblade"] .numeric').textContent === was, shown, { timeout: 15000 })
})
await step('Builds: every build in a table', async () => {
  await page.getByText('All builds', { exact: true }).click()
  await visible(page.getByRole('button', { name: 'Download CSV' }))
})
await step('Party: the same damage as on the Builds page', async () => {
  await page.keyboard.press('2')
  await visible(page.getByRole('tab', { name: 'Gear' }))
  await visible(page.getByLabel('The Godblade', { exact: true }).getByText(shown, { exact: true }))
})
await step('Party: give the hair to someone and settle the rest', async () => {
  await page.getByRole('tab', { name: /Loot/ }).click()
  const hair = page.getByRole('row', { name: /Auntie Ethel's Hair/ })
  await hair.getByRole('button', { name: 'The Godblade' }).click()
  await visible(hair.getByText('Settled'))
  await page.getByRole('button', { name: 'Settle the rest' }).click()
  await visible(page.getByText('Suggested swaps'))
  await page.getByRole('button', { name: 'Apply all' }).click()
  await page.getByText(/^Wanted by/).first().waitFor({ state: 'hidden', timeout: 15000 })
})
await step('Party: best gear, undone again', async () => {
  await page.getByLabel('Arcane Deadeye', { exact: true }).click()
  await page.getByText('Fill it for me').click()
  await page.getByRole('button', { name: 'Fill', exact: true }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
})
await step('Party: a buff, a what-if and the team', async () => {
  await page.getByRole('tab', { name: 'Buffs', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Haste, Act 1' }).click()
  await page.getByRole('checkbox', { name: 'Haste, Act 1' }).click()
  await page.getByRole('tab', { name: 'What-ifs', exact: true }).click()
  await page.getByRole('button', { name: 'Bless', exact: true }).click()
  await page.getByRole('button', { name: 'Delete what-if' }).last().click()
  await page.getByRole('tab', { name: 'Team', exact: true }).click()
  await visible(page.getByText(/Usually down in|Still up after/))
})
await step('Party: send it to the simulator', async () => {
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Whole party at Act 3' }).click()
  await page.waitForURL(/#\/simulator/)
})
await step('Simulator: results and a table tab', async () => {
  await visible(page.getByText('damage per round'))
  await page.getByRole('tab', { name: 'Attack breakdown' }).click()
  await visible(page.getByRole('button', { name: 'Download CSV' }))
})
await step('Simulator: edit a character beside the results', async () => {
  await page.getByRole('tab', { name: 'Chart' }).click()
  await page.getByRole('button', { name: 'Edit' }).first().click()
  await page.getByRole('tab', { name: /Attacks/ }).click()
  await visible(page.getByText('Crit on'))
  await visible(page.getByText('damage per round')) // The results stay in view while editing
  await page.getByRole('button', { name: 'Characters' }).click()
  await visible(page.getByRole('button', { name: 'Add' }))
})
await step('Item map: on the act the other pages use', async () => {
  await page.keyboard.press('3')
  await visible(page.getByText('Rivington', { exact: true }))
  await page.getByText('Act 2', { exact: true }).click()
  await visible(page.getByText('Shadow-Cursed Lands', { exact: true }))
})
await step('Light theme', async () => {
  await page.keyboard.press('t')
  const scheme = await page.evaluate(() => document.documentElement.getAttribute('data-mantine-color-scheme'))
  if (scheme !== 'light') throw new Error(`theme is ${scheme}`)
})

await browser.close()
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n${problems.join('\n')}`)
  process.exit(1)
}
