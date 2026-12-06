from pathlib import Path
import json
root=Path(__file__).resolve().parent
icon='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="42" fill="#102b34"/><path d="M44 65h104M44 96h104M44 127h104" stroke="#31565e" stroke-width="8"/><path d="M70 52v26M124 83v26M88 114v26" stroke="#69e5bc" stroke-width="13" stroke-linecap="round"/></svg>'
values={'HTML':(root/'app.html').read_text(),'CSS':(root/'style.css').read_text(),'JS':(root/'app.js').read_text(),'BOOKMARK':'javascript:'+__import__('urllib.parse',fromlist=['quote']).quote((root/'connector.js').read_text()+';connectV17();void(0)',safe=''),'ICON':icon,'QR':(root/'phone-qr.svg').read_text()}
(root/'assets.mjs').write_text('\n'.join('export const '+name+'='+json.dumps(value,ensure_ascii=False)+';' for name,value in values.items())+'\n')
print('Built standalone mobile assets. No V17 files changed.')
