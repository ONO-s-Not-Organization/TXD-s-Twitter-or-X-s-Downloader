export const language = {
  en: {
    download: 'Download', completed: 'Download Completed', started: 'Sent to browser',
    settings: 'Settings', history: 'Download Log',
    empty: 'No history yet.', unknown_date: 'Unknown Date', saved: 'Saved',
    toggle_theme: 'Theme', language: 'Language', load_more: 'Load more',
    theme_auto: 'Auto', theme_light: 'Light', theme_dark: 'Dark',
    retry: 'Retry failed items', cancel: 'Cancel', inProgress: 'In progress', openLink: 'Open media', encoding: 'Encoding · tap to cancel', formatGroup: 'Format & naming', behaviorGroup: 'Downloads',
    redownload_confirm: 'Already in history. Download again?',
    errors: {
      CANCELLED: 'Encoding cancelled', API_ERROR: 'API request failed',
      API_EXPIRED: 'API expired, please refresh the page',
      MEDIA_NOT_FOUND: 'No media found',
      HLS_NOT_SUPPORTED: 'HLS/m3u8 video is not supported yet',
      ERROR: 'Download failed',
      TIMEOUT: 'Download timed out',
      CONVERSION: 'Conversion failed. Try original photos or MP4 for animations.',
      PARTIAL: 'Some files failed to download'
    },
    dialog: {
      title: 'Download Settings', close: 'Close', save_history: 'Remember download history',
      auto_bookmark: 'Auto Bookmark on Download', clear_history: 'Clear All History',
      clear_confirm: 'Clear all download history?', pattern: 'File Name Pattern', preview: 'Preview:',
      photo_format: 'Photo format', original: 'Original', gif_format: 'Animated GIF', index_width: 'Index digits', no_padding: 'No padding',
      empty_pattern: 'Pattern cannot be empty.', reset: '(Reset)', shortcut: 'Keyboard Shortcut:',
      del_confirm: 'Delete this record?', pattern_tags: 'Filename tags',
      history_limit: 'History limit:', download_timeout: 'Download timeout:',
      history_unlimited: 'Unlimited',
      timeout_30s: '30 sec', timeout_45s: '45 sec', timeout_90s: '90 sec',
      pattern_hint: 'Changes auto-save. Advanced: {date-time:YYYYMMDD}, {date-time-local:…}, {full-text:50}',
      tags: {
        '{user-name}': 'User Name', '{user-id}': 'User ID', '{status-id}': 'Tweet ID',
        '{date-time}': 'Time (UTC)', '{date-time-local}': 'Time (Local)', '{full-text}': 'Full Text',
        '{fav-count}': 'Likes', '{file-type}': 'Media Type', '{file-name}': 'Original Filename',
        '{media-count}': 'Media Count', '{index}': 'Index',
        '{rt-user-name}': 'RT User Name', '{rt-user-id}': 'RT User ID'
      }
    },
    table: {
      thumb: 'Thumb', user: 'User', type: 'Type', postTime: 'Post Time',
      downTime: 'Download Time', action: 'Action', go: 'Go', del: 'Delete'
    }
  },
  zh: {
    download: '下载', completed: '下载完成', started: '已交给浏览器',
    settings: '设置', history: '下载记录',
    empty: '暂无记录。', unknown_date: '未知时间', saved: '已保存',
    toggle_theme: '主题', language: '语言', load_more: '加载更多',
    theme_auto: '跟随系统', theme_light: '浅色', theme_dark: '深色',
    retry: '只重试失败项', cancel: '取消', inProgress: '处理中', openLink: '打开媒体链接', encoding: '转码中 · 点击取消', formatGroup: '格式与命名', behaviorGroup: '下载行为',
    redownload_confirm: '该内容已在历史记录中，是否重新下载？',
    errors: {
      CANCELLED: '已取消转码', API_ERROR: '接口请求失败',
      API_EXPIRED: '接口已过期，请刷新页面重试',
      MEDIA_NOT_FOUND: '未找到媒体',
      HLS_NOT_SUPPORTED: '暂不支持 HLS/m3u8 视频流',
      ERROR: '下载失败',
      TIMEOUT: '下载超时',
      CONVERSION: '转码失败，请将图片改为保留原格式，或将动图改为 MP4。',
      PARTIAL: '部分文件下载失败'
    },
    dialog: {
      title: '下载设置', close: '关闭', save_history: '保存下载记录',
      auto_bookmark: '下载时自动加入书签', clear_history: '清除全部记录',
      clear_confirm: '确认要清除下载记录？', pattern: '文件名格式', preview: '预览:',
      photo_format: '图片格式', original: '保留原格式', gif_format: '动图格式', index_width: '序号补零', no_padding: '不补零',
      empty_pattern: '文件名格式不能为空。', reset: '(重置)', shortcut: '快捷键设定:',
      del_confirm: '删除这条记录？', pattern_tags: '插入文件名标签',
      history_limit: '历史保留:', download_timeout: '下载超时:',
      history_unlimited: '不限制',
      timeout_30s: '30秒', timeout_45s: '45秒', timeout_90s: '90秒',
      pattern_hint: '修改自动保存。高级语法: {date-time:YYYYMMDD}、{date-time-local:…}、{full-text:50}',
      tags: {
        '{user-name}': '用户名称', '{user-id}': '用户账号', '{status-id}': '推文 ID',
        '{date-time}': '时间 (UTC)', '{date-time-local}': '时间 (本地)', '{full-text}': '推文内文',
        '{fav-count}': '点赞数', '{file-type}': '媒体类型', '{file-name}': '原始文件名',
        '{media-count}': '媒体总数', '{index}': '序号',
        '{rt-user-name}': '转帖者名称', '{rt-user-id}': '转帖者账号'
      }
    },
    table: {
      thumb: '缩图', user: '用户', type: '类型', postTime: '贴文时间',
      downTime: '下载时间', action: '动作', go: '前往', del: '删除'
    }
  }
};
