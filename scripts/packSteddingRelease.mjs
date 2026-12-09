import { readFile, writeFile } from 'node:fs/promises'
import {
    artifactBasename,
    collectDistFiles,
    createDeterministicArchive,
    readPackageVersion,
} from './packRelease.ts'
import path from 'node:path'

const version = await readPackageVersion('.')
if (!/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]?)$/.test(version)) {
    throw new Error('package.json version is outside Stedding v1')
}

const snapshot = (await readFile('docs/technical-reference/openapi.json', 'utf8')).trim()
JSON.parse(snapshot)
const files = await collectDistFiles('dist')
if (!['index.html', 'config.js'].every(name => files.some(file => file.name === name))) {
    throw new Error('Production build is missing index.html or config.js')
}
files.push({
    name: 'stedding-frontend.json',
    content: Buffer.from(`{"version":${JSON.stringify(version)},"openapi":${snapshot}}\n`),
})
await writeFile(path.join(process.argv[2], artifactBasename(version)), createDeterministicArchive(files), { flag: 'wx' })
