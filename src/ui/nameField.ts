import {PROFILE} from '../config'
import {cleanName} from '../core/profile'
import {el} from './dom'

const STORAGE_KEY = 'ar-duel.name'

export type NameField = {
  root: HTMLElement
  /** 沒填或不合格時顯示提示並回傳 null */
  read: () => string | null
}

export function createNameField(): NameField {
  const input = el('input', 'name-input')
  input.type = 'text'
  input.placeholder = `最多 ${PROFILE.maxNameLength} 個字`
  input.setAttribute('autocomplete', 'nickname')
  input.enterKeyHint = 'done'
  input.value = recall()
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') input.blur()
  })

  const hint = el('span', 'field-hint')
  hint.setAttribute('role', 'alert')

  return {
    root: el('label', 'field', el('span', '', '暱稱'), input, hint),
    read: () => {
      const name = cleanName(input.value)
      input.value = name
      hint.textContent = name ? '' : '請先輸入暱稱'
      if (!name) {
        input.focus()
        return null
      }
      remember(name)
      return name
    }
  }
}

// 部分瀏覽器設定會禁止存取 localStorage，記不住暱稱不該影響遊戲
function recall(): string {
  try {
    return cleanName(localStorage.getItem(STORAGE_KEY) ?? '')
  } catch {
    return ''
  }
}

function remember(name: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, name)
  } catch {
    // 同上
  }
}
