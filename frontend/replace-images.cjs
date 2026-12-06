const fs = require('fs');
const path = require('path');

function replaceInFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  if (content.includes('images.unsplash.com/photo-')) {
    let replaced = content.replace(/https:\/\/images\.unsplash\.com\/photo-[a-zA-Z0-9\-]+\?w=(\d+)&h=(\d+)&fit=crop/g, (match, w, h) => {
      return `https://placehold.co/${w}x${h}/1a2332/0ea5e9?text=Image`;
    });
    // In case there are quotes around the URL that are not replaced
    fs.writeFileSync(filePath, replaced, 'utf8');
    console.log(`Updated ${filePath}`);
  }
}

function walk(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      walk(fullPath);
    } else if (fullPath.endsWith('.tsx') || fullPath.endsWith('.ts')) {
      replaceInFile(fullPath);
    }
  }
}

walk(path.join(__dirname, 'src'));
console.log('Done!');
