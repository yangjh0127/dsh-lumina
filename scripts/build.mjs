import {build} from 'esbuild'
await build({entryPoints:['src/client.js'],bundle:true,format:'iife',platform:'browser',target:['chrome110','firefox140','safari17.2'],outfile:'client.js',legalComments:'none',banner:{js:'/* dsh-lumina 0.1.7 | MIT | generated from src/ */'}})
