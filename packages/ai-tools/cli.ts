import { runCLI } from './run'

const { code, output } = runCLI(process.argv.slice(2))
if (code && !process.argv.includes('--json')) console.error(output)
else console.log(output)
process.exitCode = code
