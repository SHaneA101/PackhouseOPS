import assert from 'node:assert/strict'
import test from 'node:test'
import { extractQcSheetFromImage } from './qc-image-extract.js'

const image = 'data:image/jpeg;base64,YWJj'
const text = JSON.stringify({
  producer: 'Orchard',
  counts: [{
    count: 'A',
    brixReadings: [10, null, 12, 50],
    pressureRows: [{ fruit: 3, readings: [6, 7] }],
  }],
})

test('QC providers preserve blank rows and calculate the same averages', async t => {
  process.env.GEMINI_API_KEY = 'test'
  process.env.OPENAI_API_KEY = 'test'
  process.env.QC_IMAGE_PROVIDER = ''
  const request = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(String(url), /generativelanguage\.googleapis\.com/)
    const payload = JSON.parse(init.body)
    assert.equal(init.headers['x-goog-api-key'], 'test')
    assert.deepEqual(payload.contents[0].parts[1].inlineData, { mimeType: 'image/jpeg', data: 'YWJj' })
    assert.ok(payload.generationConfig.responseJsonSchema.properties.counts)
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] })
  })
  const report = await extractQcSheetFromImage(image)
  assert.equal(report.producer, 'Orchard')
  const [count] = report.counts
  assert.equal(count.brixAverage, 11)
  assert.equal(count.pressureFruitCount, 1)
  assert.equal(count.pressureRows[2].fruitAverage, 6.5)
  assert.deepEqual(count.pressureRows[0].readings, [])

  request.mock.mockImplementation(async () => Response.json({}, { status: 429 }))
  await assert.rejects(extractQcSheetFromImage(image), { status: 429 })
  request.mock.mockImplementation(async () => Response.json({ candidates: [] }))
  await assert.rejects(extractQcSheetFromImage(image), { status: 502 })
  process.env.QC_IMAGE_PROVIDER = 'openai'
  request.mock.mockImplementation(async url => {
    assert.match(String(url), /chat\/completions/)
    return Response.json({ choices: [{ message: { content: text } }] })
  })
  assert.deepEqual((await extractQcSheetFromImage(image)).counts, report.counts)
})

test('rejects invalid input and missing Gemini key before uploading', async t => {
  process.env.QC_IMAGE_PROVIDER = 'gemini'
  delete process.env.GEMINI_API_KEY
  const request = t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected request'))
  await assert.rejects(extractQcSheetFromImage('invalid'), { status: 400 })
  await assert.rejects(extractQcSheetFromImage(image), { status: 503 })
  assert.equal(request.mock.callCount(), 0)
})
