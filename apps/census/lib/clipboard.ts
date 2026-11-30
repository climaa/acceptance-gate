/**
 * Copies `text` to the clipboard and resolves whether it landed. Falls back to
 * `document.execCommand('copy')` because the Async Clipboard API is absent
 * outside secure contexts, which is how the console is reached from a phone on
 * the LAN (`http://<lan-ip>:3510/`). Never throws.
 */
export async function copyText(text: string): Promise<boolean> {
  if (await writeWithClipboardApi(text)) return true;
  return copyWithExecCommand(text);
}

async function writeWithClipboardApi(text: string): Promise<boolean> {
  const writeText = navigator.clipboard?.writeText;
  if (typeof writeText !== 'function') return false;
  try {
    await writeText.call(navigator.clipboard, text);
    return true;
  } catch {
    return false;
  }
}

/** The deprecated path: select an off-screen textarea holding `text` and copy it. */
function copyWithExecCommand(text: string): boolean {
  const previousFocus = document.activeElement;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.readOnly = true;
  textarea.setAttribute('aria-hidden', 'true');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.append(textarea);
  try {
    textarea.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
    if (previousFocus instanceof HTMLElement) previousFocus.focus();
  }
}
