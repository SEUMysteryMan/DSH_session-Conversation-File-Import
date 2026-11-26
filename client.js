window.__ModuleLoader__.load({
  id: '@local/session-file-importer',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'sessionFileImporter'
    const DEFAULT_MAX_UPLOAD = 64 * 1024 * 1024

    const zh = {
      'action.label': '导入会话文件',
      'dialog.title': '导入为新会话',
      'dialog.description': '选择一个 DSH 会话文件和接收新会话的工作区。原文件与原会话不会被修改。',
      'file.label': '会话文件',
      'file.choose': '选择文件…',
      'file.change': '重新选择',
      'file.supported': '支持 .jsonl、.json 和 DSH 会话日志 .zip，单个文件最大 {limit}。',
      'file.preserve': 'ZIP 仅导入主会话；JSONL/JSON 不包含附件内容。',
      'workspace.label': '工作区',
      'workspace.empty': '请先在 DSH 中添加一个工作区。',
      'dialog.cancel': '取消',
      'dialog.close': '关闭',
      'dialog.import': '导入',
      'dialog.importing': '正在导入…',
      'dialog.open': '打开新会话',
      'running.status': '正在上传并创建会话。关闭窗口会停止等待；如果会话已经创建，它会保留在工作区中。',
      'result.title': '新会话已创建',
      'result.created': '已在工作区 {workspace} 中创建新会话。',
      'result.titleLabel': '标题：{title}',
      'result.untitled': '未命名会话',
      'result.attachments': '已恢复 {count} 个附件。',
      'result.skipped': '{count} 个附件未随文件恢复，仅保留原引用。',
      'result.subagents': '已跳过 {count} 个子代理日志，仅导入主会话。',
      'result.refreshWarning': '会话已保存，但侧边栏刷新失败；仍可以尝试直接打开。',
      'result.details': '导入详情',
      'result.sourceId': '源会话 ID：{id}',
      'result.newId': '新会话 ID：{id}',
      'result.events': '共导入 {count} 条事件。',
      'result.migrated': '已自动转换旧版会话格式。',
      'error.required': '请选择会话文件和目标工作区。',
      'error.tooLarge': '文件过大，最多允许 {limit}。',
      'error.logTooLarge': '解压后的会话日志过大，超出导入限制。',
      'error.eventsTooLarge': '会话事件数量超出导入限制（最多 {limit} 条）。',
      'error.attachmentsTooLarge': '压缩包中的附件总大小超出导入限制。',
      'error.busy': '已有另一个导入正在进行，请稍后重试。',
      'error.workspace': '目标工作区不存在或不可用，请重新选择。',
      'error.invalid': '无法识别该会话文件，请选择 DSH 的 JSONL、JSON 或会话日志 ZIP。',
      'error.missing': 'ZIP 中未找到唯一的根会话日志；DeepSeek 网站导出包不受支持。',
      'error.unsupported': '该会话无法恢复，可能包含当前安装不支持的版本或插件私有事件。详细信息已写入 Host 日志。',
      'error.generic': '导入失败，请查看 Host 日志了解原因。',
    }

    const en = {
      'action.label': 'Import session file',
      'dialog.title': 'Import as a new session',
      'dialog.description': 'Choose a DSH session file and the workspace for the new session. The source file and session stay unchanged.',
      'file.label': 'Session file',
      'file.choose': 'Choose file…',
      'file.change': 'Change file',
      'file.supported': 'Supports .jsonl, .json, and DSH session-log .zip files. The file limit is {limit}.',
      'file.preserve': 'ZIP imports the main session only; JSONL/JSON files contain no attachment data.',
      'workspace.label': 'Workspace',
      'workspace.empty': 'Add a workspace in DSH before importing.',
      'dialog.cancel': 'Cancel',
      'dialog.close': 'Close',
      'dialog.import': 'Import',
      'dialog.importing': 'Importing…',
      'dialog.open': 'Open new session',
      'running.status': 'Uploading and creating the session. Closing this dialog stops waiting; if the session was already created, it remains in the workspace.',
      'result.title': 'New session created',
      'result.created': 'Created a new session in the {workspace} workspace.',
      'result.titleLabel': 'Title: {title}',
      'result.untitled': 'Untitled session',
      'result.attachments': 'Restored {count} attachments.',
      'result.skipped': '{count} attachments were not restored and retain their original references.',
      'result.subagents': 'Skipped {count} subagent logs; only the main session was imported.',
      'result.refreshWarning': 'The session was saved, but the sidebar refresh failed. You can still try opening it directly.',
      'result.details': 'Import details',
      'result.sourceId': 'Source session ID: {id}',
      'result.newId': 'New session ID: {id}',
      'result.events': 'Imported {count} events.',
      'result.migrated': 'An older session format was converted automatically.',
      'error.required': 'Choose a session file and a target workspace.',
      'error.tooLarge': 'The file is too large. The limit is {limit}.',
      'error.logTooLarge': 'The extracted session log is too large for the import limit.',
      'error.eventsTooLarge': 'The session has too many events for the import limit (maximum {limit}).',
      'error.attachmentsTooLarge': 'The attachments in the ZIP exceed the import size limit.',
      'error.busy': 'Another import is already running. Try again later.',
      'error.workspace': 'The target workspace is missing or unavailable. Choose another one.',
      'error.invalid': 'The file is not a recognized DSH JSONL, JSON, or session-log ZIP file.',
      'error.missing': 'The ZIP does not contain exactly one root session log. DeepSeek website exports are not supported.',
      'error.unsupported': 'The session cannot be restored. It may use an unsupported version or plugin-private events. Details were written to the Host log.',
      'error.generic': 'Import failed. Check the Host log for details.',
    }

    const CSS = `
.session-file-import-trigger{flex:none;display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;box-sizing:border-box;border:1px solid transparent;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}
.session-file-import-trigger.wide{width:38px;height:38px;border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1)}
.session-file-import-trigger:hover{background:var(--dsw-alias-interactive-bg-hover)}
.session-file-import-trigger:focus-visible,.session-file-import-dialog button:focus-visible,.session-file-import-dialog select:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}
.session-file-import-backdrop{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;pointer-events:auto;background:color-mix(in srgb,var(--dsw-alias-bg-overlay) 72%,transparent);backdrop-filter:blur(2px)}
.session-file-import-dialog{display:flex;flex-direction:column;width:min(560px,100%);max-height:min(720px,calc(100vh - 48px));box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-shadow-lv3);font-family:var(--dsw-font-family);overflow:hidden}
.session-file-import-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:22px 24px 12px}
.session-file-import-heading{margin:0;font-size:18px;font-weight:600;line-height:26px}
.session-file-import-description{margin:6px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}
.session-file-import-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border:0;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:20px;line-height:1}
.session-file-import-close:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.session-file-import-body{display:flex;flex-direction:column;gap:16px;padding:8px 24px 20px;overflow-y:auto}
.session-file-import-field{display:grid;grid-template-columns:92px minmax(0,1fr);align-items:center;gap:12px}
.session-file-import-label{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}
.session-file-import-file{display:flex;align-items:center;gap:10px;min-width:0}
.session-file-import-file-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;line-height:22px}
.session-file-import-file-size{flex:none;color:var(--dsw-alias-label-tertiary);font-size:12px}
.session-file-import-help{margin:-8px 0 0 104px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px}
.session-file-import-help p{margin:0}
.session-file-import-select{width:100%;height:36px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;box-sizing:border-box}
.session-file-import-select:disabled{opacity:.6}
.session-file-import-button{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:7px 16px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:20px;cursor:pointer;white-space:nowrap}
.session-file-import-button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.session-file-import-button.primary{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-on-color)}
.session-file-import-button.primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.session-file-import-button:disabled{cursor:default;opacity:.55}
.session-file-import-footer{display:flex;justify-content:flex-end;gap:10px;padding:16px 24px 20px;border-top:1px solid var(--dsw-alias-border-l1)}
.session-file-import-error{margin:0;padding:10px 12px;border:1px solid var(--dsw-alias-state-error-primary);border-radius:var(--dsw-radius-md);color:var(--dsw-alias-state-error-primary);font-size:13px;line-height:20px;overflow-wrap:anywhere}
.session-file-import-status{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;overflow-wrap:anywhere}
.session-file-import-success{display:flex;flex-direction:column;gap:8px;margin:0;font-size:14px;line-height:22px}
.session-file-import-success p{margin:0;overflow-wrap:anywhere}
.session-file-import-success .title{font-weight:600}
.session-file-import-success .warning{color:var(--dsw-alias-state-warn-primary)}
.session-file-import-details{margin-top:4px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:10px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.session-file-import-details summary{cursor:pointer;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}
.session-file-import-details p{margin:5px 0 0;overflow-wrap:anywhere}
.session-file-import-progress{width:100%;height:6px;margin:0;accent-color:var(--dsw-alias-state-business-primary)}
.session-file-import-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.session-file-import-hidden{display:none}
@media(max-width:520px){.session-file-import-backdrop{padding:12px}.session-file-import-dialog{max-height:calc(100vh - 24px)}.session-file-import-header{padding:18px 18px 10px}.session-file-import-body{padding:8px 18px 16px}.session-file-import-footer{padding:14px 18px 16px}.session-file-import-field{grid-template-columns:1fr;gap:6px}.session-file-import-help{margin-left:0}.session-file-import-footer{flex-wrap:wrap}.session-file-import-footer .primary{flex:1}}
`

    function createController() {
      let snapshot = { open: false, generation: 0 }
      const listeners = new Set()
      const emit = () => { for (const listener of [...listeners]) listener() }
      return {
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        getSnapshot: () => snapshot,
        open() {
          snapshot = { open: true, generation: snapshot.generation + 1 }
          emit()
        },
        close() {
          snapshot = { ...snapshot, open: false }
          emit()
        },
      }
    }

    function ImportIcon({ size = 18 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 20 20',
        fill: 'none',
        'aria-hidden': true,
      },
      h('path', { d: 'M10 3v9m-3.5-3.5L10 12l3.5-3.5M4 13.5v2A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5v-2', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    function formatBytes(bytes) {
      if (bytes < 1024) return `${bytes} B`
      const units = ['KiB', 'MiB', 'GiB']
      let value = bytes
      let unit = 'B'
      for (const next of units) {
        if (value < 1024) break
        value /= 1024
        unit = next
      }
      return `${value >= 10 ? value.toFixed(1) : value.toFixed(2)} ${unit}`
    }

    function errorText(error, t, maxUploadBytes, maxEvents) {
      const code = error && typeof error.code === 'string' ? error.code : ''
      if (code === 'busy') return t('error.busy')
      if (code === 'too-large') return t('error.tooLarge', { limit: formatBytes(maxUploadBytes) })
      if (code === 'log-too-large') return t('error.logTooLarge')
      if (code === 'attachments-too-large') return t('error.attachmentsTooLarge')
      if (code === 'too-many-events') return t('error.eventsTooLarge', { limit: String(maxEvents) })
      if (code.startsWith('workspace-')) return t('error.workspace')
      if (code === 'missing-session') return t('error.missing')
      if (code === 'unsupported-session') return t('error.unsupported')
      if (['invalid-file', 'invalid-archive', 'empty-file', 'content-type'].includes(code)) return t('error.invalid')
      return t('error.generic')
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'uiWorkspace'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'session-file-importer: dictionaries')
        const controller = createController()

        async function importFile(file, workspaceId, signal) {
          const query = new URLSearchParams({ workspaceId, name: file.name })
          const response = await fetch(`api/session-file-import?${query}`, {
            method: 'POST',
            headers: { 'content-type': 'application/octet-stream' },
            body: file,
            cache: 'no-store',
            signal,
          })
          let payload
          try {
            payload = await response.json()
          } catch {
            throw new Error(`Host answered ${response.status} with an invalid response`)
          }
          if (!response.ok || payload?.ok !== true) {
            const detail = payload?.error
            const error = new Error(detail?.message ?? `Host answered ${response.status}`)
            error.code = detail?.code ?? 'internal'
            throw error
          }
          return payload.value
        }

        function ImportTrigger(props) {
          const t = props.t
          if (typeof props.useRemoteAccess === 'function' && !props.useRemoteAccess('session/create')) return props.children
          return h(React.Fragment, null,
            props.children,
            h('style', null, CSS),
            h('button', {
              type: 'button',
              className: `session-file-import-trigger${props.wide ? ' wide' : ''}`,
              title: t('action.label'),
              'aria-label': t('action.label'),
              onClick: controller.open,
            }, h(ImportIcon, { size: props.wide ? 15 : 18 })),
          )
        }

        function ImportDialog(props) {
          const { t, onClose } = props
          const workspaces = props.useWorkspaces(state => state.items)
          const currentSessionId = props.useSessions(state => Object.values(state.byId)
            .find(session => (session.retainedBy?.mainView ?? 0) > 0)?.id)
          const [file, setFile] = React.useState(null)
          const [workspaceId, setWorkspaceId] = React.useState('')
          const [phase, setPhase] = React.useState('editing')
          const [result, setResult] = React.useState(null)
          const [error, setError] = React.useState(null)
          const [maxUploadBytes, setMaxUploadBytes] = React.useState(DEFAULT_MAX_UPLOAD)
          const [maxEvents, setMaxEvents] = React.useState(200_000)
          const [refreshWarning, setRefreshWarning] = React.useState(false)
          const fileInput = React.useRef(null)
          const chooseButton = React.useRef(null)
          const dialog = React.useRef(null)
          const request = React.useRef(null)
          const cancelButton = React.useRef(null)
          const openButton = React.useRef(null)
          const errorMessage = React.useRef(null)
          const skipRestoreFocus = React.useRef(false)

          const close = React.useCallback(() => {
            request.current?.abort()
            onClose()
          }, [onClose])

          React.useEffect(() => {
            const current = workspaces.find(item => currentSessionId !== undefined && item.sessionIds.includes(currentSessionId))
            if (workspaceId !== '' && workspaces.some(item => item.workspaceId === workspaceId)) return
            setWorkspaceId(current?.workspaceId ?? workspaces[0]?.workspaceId ?? '')
          }, [workspaces, currentSessionId, workspaceId])

          React.useEffect(() => {
            const limits = new AbortController()
            void fetch('api/session-file-import', { cache: 'no-store', signal: limits.signal })
              .then(response => response.ok ? response.json() : undefined)
              .then(payload => {
                const limit = payload?.value?.maxUploadBytes
                const events = payload?.value?.maxEvents
                if (Number.isSafeInteger(limit) && limit > 0) setMaxUploadBytes(limit)
                if (Number.isSafeInteger(events) && events > 0) setMaxEvents(events)
              })
              .catch(() => undefined)
            return () => { limits.abort() }
          }, [])

          React.useEffect(() => {
            if (file !== null && file.size > maxUploadBytes) {
              setError(t('error.tooLarge', { limit: formatBytes(maxUploadBytes) }))
            }
          }, [file, maxUploadBytes, t])

          React.useEffect(() => {
            const previous = document.activeElement
            const frame = requestAnimationFrame(() => { chooseButton.current?.focus() })
            const onKeyDown = event => {
              if (event.key === 'Escape') {
                event.preventDefault()
                close()
                return
              }
              if (event.key !== 'Tab' || dialog.current === null) return
              const focusable = [...dialog.current.querySelectorAll('button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')]
                .filter(element => element.getClientRects().length > 0)
              if (focusable.length === 0) {
                event.preventDefault()
                dialog.current.focus()
                return
              }
              const first = focusable[0]
              const last = focusable[focusable.length - 1]
              if (!dialog.current.contains(document.activeElement)) {
                event.preventDefault()
                ;(event.shiftKey ? last : first).focus()
                return
              }
              if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
              }
            }
            document.addEventListener('keydown', onKeyDown)
            return () => {
              cancelAnimationFrame(frame)
              document.removeEventListener('keydown', onKeyDown)
              if (!skipRestoreFocus.current && previous && typeof previous.focus === 'function') previous.focus()
            }
          }, [close])

          React.useEffect(() => {
            if (phase === 'running') cancelButton.current?.focus()
            else if (phase === 'done') openButton.current?.focus()
          }, [phase])

          React.useEffect(() => {
            if (error !== null) errorMessage.current?.focus()
          }, [error])

          React.useEffect(() => () => { request.current?.abort() }, [])

          const submit = async () => {
            if (file === null || workspaceId === '') {
              setError(t('error.required'))
              return
            }
            if (file.size > maxUploadBytes) {
              setError(t('error.tooLarge', { limit: formatBytes(maxUploadBytes) }))
              return
            }
            const abort = new AbortController()
            request.current = abort
            setPhase('running')
            setError(null)
            setRefreshWarning(false)
            try {
              const imported = await importFile(file, workspaceId, abort.signal)
              let warned = false
              try {
                if (typeof ctx.sessions.refresh === 'function') await ctx.sessions.refresh()
                else await ctx.sessions.refreshProjections(imported.sessionId)
              } catch (refreshError) {
                warned = true
                console.error('session-file-importer: session list refresh failed', refreshError)
              }
              if (abort.signal.aborted) return
              setResult(imported)
              setRefreshWarning(warned)
              setPhase('done')
            } catch (importError) {
              if (abort.signal.aborted) return
              setError(errorText(importError, t, maxUploadBytes, maxEvents))
              setPhase('editing')
            } finally {
              if (request.current === abort) request.current = null
            }
          }

          const running = phase === 'running'
          const selectedWorkspace = workspaces.find(item => item.workspaceId === workspaceId)
          return h('div', {
            className: 'session-file-import-backdrop',
            onMouseDown: event => { if (event.target === event.currentTarget) close() },
          }, h('section', {
            ref: dialog,
            className: 'session-file-import-dialog',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'session-file-import-heading',
            'aria-describedby': 'session-file-import-description',
            tabIndex: -1,
          },
          h('style', null, CSS),
          h('header', { className: 'session-file-import-header' },
            h('div', null,
              h('h2', { className: 'session-file-import-heading', id: 'session-file-import-heading' },
                t(phase === 'done' ? 'result.title' : 'dialog.title')),
              h('p', { className: 'session-file-import-description', id: 'session-file-import-description' },
                phase === 'done' && result !== null
                  ? t('result.created', { workspace: result.workspaceTitle })
                  : t('dialog.description')),
            ),
            h('button', { type: 'button', className: 'session-file-import-close', 'aria-label': t('dialog.close'), title: t('dialog.close'), onClick: close }, '×'),
          ),
          phase === 'done' && result !== null
            ? h(React.Fragment, null,
                h('div', { className: 'session-file-import-body' },
                  h('div', { className: 'session-file-import-success', role: 'status' },
                    h('p', { className: 'title' }, result.title ? t('result.titleLabel', { title: result.title }) : t('result.untitled')),
                    result.attachmentsRestored > 0 && h('p', null, t('result.attachments', { count: String(result.attachmentsRestored) })),
                    result.attachmentsSkipped > 0 && h('p', { className: 'warning' }, t('result.skipped', { count: String(result.attachmentsSkipped) })),
                    result.subagentCount > 0 && h('p', { className: 'warning' }, t('result.subagents', { count: String(result.subagentCount) })),
                    refreshWarning && h('p', { className: 'warning' }, t('result.refreshWarning')),
                    h('details', { className: 'session-file-import-details' },
                      h('summary', null, t('result.details')),
                      h('p', null, t('result.sourceId', { id: result.sourceSessionId })),
                      h('p', null, t('result.newId', { id: result.sessionId })),
                      h('p', null, t('result.events', { count: String(result.eventCount) })),
                      result.sourceVersion < 4 && h('p', null, t('result.migrated')),
                    ),
                  ),
                ),
                h('footer', { className: 'session-file-import-footer' },
                  h('button', { type: 'button', className: 'session-file-import-button', onClick: close }, t('dialog.close')),
                  h('button', {
                    ref: openButton,
                    type: 'button',
                    className: 'session-file-import-button primary',
                    onClick: () => {
                      skipRestoreFocus.current = true
                      ctx.uiWorkspace.openSession(result.sessionId)
                      close()
                    },
                  }, t('dialog.open')),
                ),
              )
            : h('form', {
                onSubmit: event => {
                  event.preventDefault()
                  if (!running) void submit()
                },
              },
              h('div', { className: 'session-file-import-body' },
                h('div', { className: 'session-file-import-field' },
                  h('span', { className: 'session-file-import-label' }, t('file.label')),
                  h('div', { className: 'session-file-import-file' },
                    file !== null && h('span', { className: 'session-file-import-file-text', title: file.name }, file.name),
                    file !== null && h('span', { className: 'session-file-import-file-size' }, formatBytes(file.size)),
                    h('button', {
                      ref: chooseButton,
                      type: 'button',
                      className: 'session-file-import-button',
                      disabled: running,
                      onClick: () => { fileInput.current?.click() },
                    }, t(file === null ? 'file.choose' : 'file.change')),
                    h('input', {
                      ref: fileInput,
                      className: 'session-file-import-hidden',
                      type: 'file',
                      accept: '.jsonl,.json,.zip,application/zip,application/json,text/plain',
                      'aria-label': t('file.label'),
                      tabIndex: -1,
                      onChange: event => {
                        const chosen = event.target.files?.[0]
                        if (chosen !== undefined) {
                          setFile(chosen)
                          setError(chosen.size > maxUploadBytes
                            ? t('error.tooLarge', { limit: formatBytes(maxUploadBytes) })
                            : null)
                        }
                        event.target.value = ''
                      },
                    }),
                    h('span', {
                      className: 'session-file-import-sr',
                      role: 'status',
                      'aria-live': 'polite',
                    }, file === null ? '' : `${file.name}, ${formatBytes(file.size)}`),
                  ),
                ),
                h('div', { className: 'session-file-import-help' },
                  h('p', null, t('file.supported', { limit: formatBytes(maxUploadBytes) })),
                  h('p', null, t('file.preserve')),
                ),
                h('div', { className: 'session-file-import-field' },
                  h('label', { className: 'session-file-import-label', htmlFor: 'session-file-import-workspace' }, t('workspace.label')),
                  h('select', {
                    id: 'session-file-import-workspace',
                    className: 'session-file-import-select',
                    value: workspaceId,
                    disabled: running || workspaces.length === 0,
                    onChange: event => {
                      setWorkspaceId(event.target.value)
                      setError(null)
                    },
                  },
                  workspaces.length === 0 && h('option', { value: '' }, t('workspace.empty')),
                  workspaces.map(workspace => h('option', { key: workspace.workspaceId, value: workspace.workspaceId }, `${workspace.title} — ${workspace.path}`))),
                ),
                selectedWorkspace === undefined && workspaces.length === 0 && h('p', { className: 'session-file-import-status' }, t('workspace.empty')),
                running && h('p', { className: 'session-file-import-status', role: 'status' }, t('running.status')),
                running && h('progress', { className: 'session-file-import-progress', 'aria-label': t('dialog.importing') }),
                error !== null && h('p', { ref: errorMessage, className: 'session-file-import-error', role: 'alert', tabIndex: -1 }, error),
              ),
              h('footer', { className: 'session-file-import-footer' },
                h('button', {
                  ref: cancelButton,
                  type: 'button',
                  className: 'session-file-import-button',
                  onClick: close,
                }, t(running ? 'dialog.close' : 'dialog.cancel')),
                h('button', {
                  type: 'submit',
                  className: 'session-file-import-button primary',
                  disabled: running || file === null || workspaceId === '',
                }, t(running ? 'dialog.importing' : 'dialog.import')),
              ),
            ),
          ))
        }

        function ImportOverlay(props) {
          const snapshot = React.useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
          if (!snapshot.open) return null
          return h(ImportDialog, { key: snapshot.generation, ...props, onClose: controller.close })
        }

        ctx.slots.inject('sidebar.session.action', () => ctx.slots.register({
          name: 'sidebar.session.action',
          id: 'session-file-importer',
          locale: NS,
          order: 40,
        }, ImportTrigger))
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'session-file-importer.dialog',
          locale: NS,
          order: 60,
        }, ImportOverlay))
        ctx.effect(() => () => { controller.close() }, 'session-file-importer: dialog')
      },
    }
  },
})
