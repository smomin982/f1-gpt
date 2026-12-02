import { DataAPIClient } from '@datastax/astra-db-ts'
import { PuppeteerWebBaseLoader } from '@langchain/community/document_loaders/web/puppeteer'
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter'
import { parseArgs } from 'node:util'
import 'dotenv/config'
import { seedData } from './seed-data'

const f1Data = [
    'https://en.wikipedia.org/wiki/Formula_One',
    'https://www.formula1.com/en/latest/all',
    'https://www.formula1.com/en/racing/2024.html',
    'https://www.autosport.com/f1/',
    'https://www.motorsport.com/f1/',
    'https://www.espn.com/f1/',
    'https://www.bbc.com/sport/formula1',
    'https://www.skysports.com/f1',
    'https://en.wikipedia.org/wiki/List_of_Formula_One_drivers',
    'https://en.wikipedia.org/wiki/List_of_Formula_One_constructors',
    'https://www.fia.com/formula-1'
]

const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 512,
    chunkOverlap: 100
})

const scrapePage = async (url: string) => {
    const loader = new PuppeteerWebBaseLoader(url, {
        launchOptions: {
            headless: true
        },
        gotoOptions: {
            waitUntil: 'domcontentloaded'
        },
        evaluate: async (page, browser) => {
            const result = await page.evaluate(() => document.body.innerHTML)
            await browser.close()
            return result
        }
    })

    return (await loader.scrape()).replace(/<[^>]*>?/gm, '')
}

const main = async () => {
    const { values } = parseArgs({ options: { rebuild: { type: 'string' }, help: { type: 'boolean' } } })
    if (values.help) {
        console.log('Usage: npm run seed [-- --rebuild NEW_COLLECTION]')
        return
    }

    const { ASTRA_DB_NAMESPACE, ASTRA_DB_COLLECTION, ASTRA_DB_API_ENDPOINT, ASTRA_DB_APPLICATION_TOKEN } = process.env
    if (!ASTRA_DB_COLLECTION || !ASTRA_DB_API_ENDPOINT || !ASTRA_DB_APPLICATION_TOKEN) {
        throw new Error('Set ASTRA_DB_COLLECTION, ASTRA_DB_API_ENDPOINT, and ASTRA_DB_APPLICATION_TOKEN before seeding.')
    }

    const client = new DataAPIClient(ASTRA_DB_APPLICATION_TOKEN)
    const db = client.db(ASTRA_DB_API_ENDPOINT, { keyspace: ASTRA_DB_NAMESPACE })
    const { pipeline } = await import('@xenova/transformers')
    const model = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2')
    const { target, written } = await seedData({
        db,
        activeCollection: ASTRA_DB_COLLECTION,
        replacementCollection: values.rebuild,
        sources: f1Data,
        readChunks: async source => {
            console.log('Processing:', source)
            return splitter.splitText(await scrapePage(source))
        },
        embed: async text => Array.from((await model(text, { pooling: 'mean', normalize: true })).data),
    })

    console.log('Wrote', written, 'chunks to', target)
    if (values.rebuild !== undefined) {
        console.log('Replacement verified. Set ASTRA_DB_COLLECTION=' + target + ' when ready to switch over.')
    }
}

main().catch(error => {
    console.error('Error during seeding:', error)
    process.exitCode = 1
})
