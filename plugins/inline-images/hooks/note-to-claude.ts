export function noteToClaude(webImageHosts: readonly string[]): string {
  return [
    "The inline-images plugin draws the Markdown images in your replies as pictures in the user's terminal.",
    'When a chart, screenshot, diagram, or other image file helps the user, embed it with ![description](path) on a line of its own instead of only naming its path.',
    'Local PNG, JPEG, GIF, and BMP files are drawn; WebP and SVG are not, so convert those to PNG.',
    webImageRule(webImageHosts),
  ].join(' ')
}

function webImageRule(hosts: readonly string[]): string {
  return hosts.length === 0
    ? 'Web images are not drawn, so download one first if it should be seen.'
    : `Web images are drawn only over https from these hosts: ${hosts.join(', ')}.`
}
