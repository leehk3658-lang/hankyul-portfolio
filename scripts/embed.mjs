import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const assets = 'assets/studio-task-assets/t04-real-information-board';
const manifest = JSON.parse(read(assets + '/asset-manifest.json'));
for (const {path, bytes, sha256} of manifest.files) {
  const data = readFileSync(assets + '/' + path);
  if (data.length !== bytes || digest(data) !== sha256) throw Error('Invalid asset: ' + path);
}
const fixtures = Object.fromEntries(readdirSync(assets + '/fixtures').map(filename => [
  filename.replace(/\.json$/, ''), JSON.parse(read(assets + '/fixtures/' + filename))
]));
const client = read('worker/client.js').replace('REFERENCE_ADAPTER', () => read(assets + '/adapter-reset.example.js'));
const report = [
  manifest.package_id, '목록 내 ' + manifest.files.length + '개 파일 해시 일치',
  ...manifest.files.map(item => item.path + '  ' + item.sha256),
  'asset-manifest.json  ' + digest(readFileSync(assets + '/asset-manifest.json'))
].join('\n');
const sourceCommit = process.env.T04_LOCAL_BUILD ? '' : execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
const archive = sourceCommit ? execFileSync('git', ['archive', '--format=tar.gz', sourceCommit]).toString('base64') : '';
process.stdout.write([
  'const page = ' + JSON.stringify(read('worker/index.html')) + ';',
  'const sourceCommit = ' + JSON.stringify(sourceCommit) + ';',
  'const sourceArchive = ' + JSON.stringify(archive) + ';',
  'const client = [',
  '  "const source = " + JSON.stringify(source) + ";",',
  '  ' + JSON.stringify('const sourceCommit = ' + JSON.stringify(sourceCommit) + ';'),
  '  ,' + JSON.stringify('const fixtures = ' + JSON.stringify(fixtures) + ';'),
  '  ,' + JSON.stringify('const assetReport = ' + JSON.stringify(report) + ';'),
  '  ,' + JSON.stringify(client),
  '].join("\\n");'
].join('\n') + '\n');
