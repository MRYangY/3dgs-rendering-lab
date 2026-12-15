const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.dirname(__dirname);
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
for (const entry of fs.readdirSync(__dirname, { withFileTypes: true })) {
  if (!entry.isDirectory() || !/^\d+-/.test(entry.name)) continue;
  const dir = 'demos/' + entry.name;
  const url = 'https://mryangy.github.io/3dgs-rendering-lab/' + dir + '/';
  test(entry.name + ' has a live link and recorded preview', () => {
    assert.ok(fs.statSync(path.join(root, dir, 'index.html')).size);
    const gif = fs.readFileSync(path.join(root, dir, 'experiment.gif'));
    assert.match(gif.toString('ascii', 0, 6), /^GIF8[79]a$/);
    const number = entry.name.split('-')[0];
    for (const file of ['README.md', 'README.zh-CN.md', dir + '/README.md']) {
      const local = file.startsWith('demos/');
      const section = local ? read(file) : read(file).split(/^## /m)
        .find(part => part.startsWith(number + ' '));
      assert.ok(section, file + ' missing section ' + number);
      assert.ok(section.includes('](' + url + ')'), file + ' missing ' + url);
      const image = (local ? '' : dir + '/') + 'experiment.gif';
      assert.ok(section.split('\n').some(line => line.startsWith('![') &&
        line.includes('](' + image + ')')), file + ' missing ' + image);
    }
  });
}
