import {readFileSync, writeFileSync} from 'node:fs'
const schema = readFileSync('prisma/schema.prisma','utf8')
writeFileSync('prisma/postgres/schema.prisma', schema.replace('provider = "sqlite"','provider = "postgresql"'))
