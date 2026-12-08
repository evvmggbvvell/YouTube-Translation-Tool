(function () {
  "use strict";
  var languages = YTT.Constants.UI_LANGUAGES;
  var translatedLanguages = ["en", "ja", "ko", "zh-CN"];
  var strings = {
    "common.action.translate": ["Translate", "翻訳", "번역", "翻译"],
    "common.action.cancel": ["Cancel", "キャンセル", "취소", "取消"],
    "common.action.save": ["Save", "保存", "저장", "保存"],
    "settings.general.interfaceLanguage": ["UI language", "表示言語", "인터페이스 언어", "界面语言"],
    "settings.general.interfaceTheme": ["Interface theme", "外観テーマ", "인터페이스 테마", "界面主题"],
    "settings.subtitle.appearance": ["Subtitle appearance", "字幕の外観", "자막 모양", "字幕外观"],
    "settings.subtitle.manageFonts": ["Manage fonts", "フォントを管理", "글꼴 관리", "管理字体"],
    "settings.cache.clear": ["Clear cache", "キャッシュを消去", "캐시 지우기", "清除缓存"],
    "settings.reset.action": ["Restore defaults", "既定の設定に戻す", "기본 설정 복원", "恢复默认设置"],
    "panel.subtitle.settingsLabel": [
      "Subtitle translation settings",
      "字幕翻訳設定",
      "자막 번역 설정",
      "字幕翻译设置"
    ],
    "panel.subtitle.tokenSavingHint": [
      "Translate only 90 seconds ahead of playback",
      "再生位置から先の90秒間のみ翻訳",
      "재생 위치부터 90초 앞까지만 번역",
      "仅提前翻译当前播放位置后 90 秒"
    ],
    "settings.apiKey.placeholder": ["Enter API key", "API キーを入力", "API 키 입력", "请输入 API Key"],
    "panel.status.translatedProgress": [
      "Translated {0} / {1}",
      "翻訳済み {0} / {1}",
      "번역 완료 {0} / {1}",
      "已翻译 {0} / {1}"
    ],
    "删除 DeepSeek API Key？": [
      "Delete DeepSeek API key?",
      "DeepSeek の API キーを削除しますか？",
      "DeepSeek API 키를 삭제할까요?"
    ],
    "删除 Gemini API Key？": [
      "Delete Gemini API key?",
      "Gemini の API キーを削除しますか？",
      "Gemini API 키를 삭제할까요?"
    ],
    "需要重新配置 API Key 才能继续使用 DeepSeek 翻译。": [
      "Configure an API key again to resume DeepSeek translation.",
      "DeepSeek 翻訳を再開するには API キーを再設定してください。",
      "DeepSeek 번역을 다시 사용하려면 API 키를 설정해야 합니다."
    ],
    "需要重新配置 API Key 才能继续使用 Gemini 翻译。": [
      "Configure an API key again to resume Gemini translation.",
      "Gemini 翻訳を再開するには API キーを再設定してください。",
      "Gemini 번역을 다시 사용하려면 API 키를 설정해야 합니다."
    ],
    "清空翻译缓存？": [
      "Clear translation cache?",
      "翻訳キャッシュを消去しますか？",
      "번역 캐시를 지울까요?"
    ],
    "将删除普通翻译缓存。再次翻译时需重新生成译文。外部字幕译文缓存保留。": [
      "Cached translations will be regenerated when needed. The external subtitle translation cache is kept.",
      "通常の翻訳キャッシュを消去します。次回の翻訳時に再生成されます。外部字幕の翻訳キャッシュは保持します。",
      "일반 번역 캐시가 삭제되며 다음 번역 시 다시 생성됩니다. 외부 자막 번역 캐시는 유지됩니다."
    ],
    "清空外部字幕译文缓存？": [
      "Clear external subtitle translations?",
      "外部字幕の翻訳キャッシュを消去しますか？",
      "외부 자막 번역 캐시를 지울까요?"
    ],
    "将删除外部字幕译文，保留原始字幕文件、视频关联和时间轴校准。": [
      "External subtitle translations will be removed. Original files, video links, and timing adjustments are kept.",
      "外部字幕の翻訳を消去します。元のファイル、動画との関連付け、タイミング調整は保持します。",
      "외부 자막 번역이 삭제됩니다. 원본 파일, 동영상 연결 및 타이밍 조정은 유지됩니다."
    ],
    "删除全部外部字幕？": [
      "Delete all external subtitles?",
      "すべての外部字幕を削除しますか？",
      "모든 외부 자막을 삭제할까요?"
    ],
    "将永久删除全部外部字幕文件、视频关联、时间轴校准及对应译文。": [
      "This permanently deletes all external subtitle files, video links, timing adjustments, and their translations.",
      "すべての外部字幕ファイル、動画との関連付け、タイミング調整、翻訳を完全に削除します。",
      "모든 외부 자막 파일, 동영상 연결, 타이밍 조정 및 해당 번역이 영구 삭제됩니다."
    ],
    外部字幕资料库: ["External subtitle library", "外部字幕ライブラリ", "외부 자막 라이브러리"],
    查看已保存文件: ["View saved files", "保存済みファイルを表示", "저장한 파일 보기"],
    "暂无外部字幕文件。": [
      "No external subtitle files yet.",
      "外部字幕ファイルはありません。",
      "외부 자막 파일이 없습니다."
    ],
    "无法读取外部字幕资料库。": [
      "Could not load the external subtitle library.",
      "外部字幕ライブラリを読み込めませんでした。",
      "외부 자막 라이브러리를 불러오지 못했습니다."
    ],
    "正在读取外部字幕资料库…": [
      "Loading the external subtitle library…",
      "外部字幕ライブラリを読み込み中…",
      "외부 자막 라이브러리를 불러오는 중…"
    ],
    未命名外部字幕: ["Unnamed external subtitle", "名前のない外部字幕", "이름 없는 외부 자막"],
    "打开视频 {0}": ["Open video {0}", "動画 {0} を開く", "동영상 {0} 열기"],
    无视频关联: ["No linked videos", "関連付けられた動画なし", "연결된 동영상 없음"],
    "删除外部字幕文件 {0}": [
      "Delete external subtitle file {0}",
      "外部字幕ファイル {0} を削除",
      "외부 자막 파일 {0} 삭제"
    ],
    "删除外部字幕文件？": [
      "Delete external subtitle file?",
      "外部字幕ファイルを削除しますか？",
      "외부 자막 파일을 삭제할까요?"
    ],
    "将永久删除「{0}」、关联视频（{1}）的时间轴校准及对应译文，并解除这些关联。此操作无法撤销。": [
      "This permanently deletes “{0}”, its timing adjustments and translations for linked videos ({1}), and removes those links. This cannot be undone.",
      "「{0}」、関連動画（{1}）のタイミング調整と翻訳を完全に削除し、関連付けを解除します。この操作は元に戻せません。",
      "‘{0}’, 연결된 동영상({1})의 타이밍 조정 및 번역을 영구 삭제하고 연결을 해제합니다. 이 작업은 되돌릴 수 없습니다."
    ],
    "将永久删除「{0}」及其对应译文。此操作无法撤销。": [
      "This permanently deletes “{0}” and its translations. This cannot be undone.",
      "「{0}」と対応する翻訳を完全に削除します。この操作は元に戻せません。",
      "‘{0}’ 및 해당 번역을 영구 삭제합니다. 이 작업은 되돌릴 수 없습니다."
    ],
    "删除超时，无法确认结果。": [
      "Deletion timed out. The outcome is unconfirmed.",
      "削除がタイムアウトしたため、結果を確認できません。",
      "삭제 시간이 초과되어 결과를 확인할 수 없습니다."
    ],
    "已删除外部字幕文件。": [
      "External subtitle file deleted.",
      "外部字幕ファイルを削除しました。",
      "외부 자막 파일을 삭제했습니다."
    ],
    "外部字幕资料库已更新，请重新确认删除。": [
      "The library changed. Review the file and confirm deletion again.",
      "ライブラリが更新されました。ファイルを確認して削除をやり直してください。",
      "라이브러리가 변경되었습니다. 파일을 확인하고 삭제를 다시 진행하세요."
    ],
    "删除外部字幕文件失败。": [
      "Could not delete the external subtitle file.",
      "外部字幕ファイルを削除できませんでした。",
      "외부 자막 파일을 삭제하지 못했습니다."
    ],
    翻译缓存总用量: [
      "Total translation cache usage",
      "翻訳キャッシュの合計使用量",
      "전체 번역 캐시 사용량"
    ],
    "普通译文：{0}": ["Regular translations: {0}", "通常の翻訳：{0}", "일반 번역: {0}"],
    "外部字幕译文：{0}": [
      "External subtitle translations: {0}",
      "外部字幕の翻訳：{0}",
      "외부 자막 번역: {0}"
    ],
    "读取中…": ["Loading…", "読み込み中…", "불러오는 중…"],
    无法读取: ["Unavailable", "読み取り不可", "읽을 수 없음"],
    "最大容量 {0} MB": ["Limit: {0} MB", "上限 {0} MB", "최대 용량 {0} MB"],
    "正在读取缓存用量…": [
      "Loading cache usage…",
      "キャッシュ使用量を読み込み中…",
      "캐시 사용량을 불러오는 중…"
    ],
    "仍有历史字幕缓存待迁移，总用量暂无法确认。": [
      "Older subtitle cache is awaiting migration. Total usage is unconfirmed.",
      "移行待ちの旧字幕キャッシュがあるため、合計使用量を確認できません。",
      "이전 자막 캐시가 마이그레이션 대기 중이어서 전체 사용량을 확인할 수 없습니다."
    ],
    "部分统计不可用，总用量暂无法确认。": [
      "Some figures are unavailable. Total usage is unconfirmed.",
      "一部の使用量を取得できないため、合計を確認できません。",
      "일부 사용량을 확인할 수 없어 전체 사용량을 표시할 수 없습니다."
    ],
    "{0} 个文件，{1} 个视频关联": [
      "{0} files, {1} video links",
      "{0} 件のファイル、動画との関連付け {1} 件",
      "파일 {0}개, 동영상 연결 {1}개"
    ],
    "清理超时，无法确认实际结果。": [
      "Cleanup timed out. The outcome is unconfirmed.",
      "消去がタイムアウトしたため、結果を確認できません。",
      "정리 시간이 초과되어 결과를 확인할 수 없습니다."
    ],
    "已清空当前译文，但早期字幕缓存清理失败。": [
      "Current translations were cleared. The older subtitle cache could not be cleared.",
      "現在の翻訳を消去しましたが、旧字幕キャッシュは消去できませんでした。",
      "현재 번역은 삭제했지만 이전 자막 캐시를 삭제하지 못했습니다."
    ],
    "已清空早期字幕缓存，但当前译文清理失败。": [
      "The older subtitle cache was cleared. Current translations could not be cleared.",
      "旧字幕キャッシュを消去しましたが、現在の翻訳は消去できませんでした。",
      "이전 자막 캐시는 삭제했지만 현재 번역을 삭제하지 못했습니다."
    ],
    "已清空全部翻译缓存。": [
      "All translation caches cleared.",
      "すべての翻訳キャッシュを消去しました。",
      "모든 번역 캐시를 삭제했습니다."
    ],
    "清空全部翻译缓存失败。": [
      "Could not clear all translation caches.",
      "すべての翻訳キャッシュを消去できませんでした。",
      "모든 번역 캐시를 삭제하지 못했습니다."
    ],
    "清空全部翻译缓存？": [
      "Clear all translation caches?",
      "すべての翻訳キャッシュを消去しますか？",
      "모든 번역 캐시를 삭제할까요?"
    ],
    "将清空普通译文、外部字幕译文及早期字幕缓存。原始字幕、视频关联、校准、字体、凭据和偏好均保留。":
      [
        "Clears regular translations, external subtitle translations, and the older subtitle cache. Original subtitles, video links, timing adjustments, fonts, credentials, and preferences are kept.",
        "通常の翻訳、外部字幕の翻訳、旧字幕キャッシュを消去します。元の字幕、動画との関連付け、タイミング調整、フォント、認証情報、設定は保持します。",
        "일반 번역, 외부 자막 번역, 이전 자막 캐시를 삭제합니다. 원본 자막, 동영상 연결, 타이밍 조정, 글꼴, 인증 정보 및 환경설정은 유지됩니다."
      ],
    清空全部翻译缓存: ["Clear all translations", "すべての翻訳を消去", "모든 번역 삭제"],
    翻译缓存清理: ["Translation cache cleanup", "翻訳キャッシュの消去", "번역 캐시 정리"],
    "已清空普通译文。": [
      "Regular translations cleared.",
      "通常の翻訳を消去しました。",
      "일반 번역을 삭제했습니다."
    ],
    "清空普通译文？": [
      "Clear regular translations?",
      "通常の翻訳を消去しますか？",
      "일반 번역을 삭제할까요?"
    ],
    清空普通译文: ["Clear regular translations", "通常の翻訳を消去", "일반 번역 삭제"],
    "删除此字体？": ["Delete this font?", "このフォントを削除しますか？", "이 글꼴을 삭제할까요?"],
    "将删除「{0}」。若字幕正在使用此字体，将恢复默认字体。": [
      "This will delete “{0}”. Subtitles using this font will switch to the default font.",
      "「{0}」を削除します。字幕に使用中の場合は既定のフォントに戻ります。",
      "‘{0}’을 삭제합니다. 자막에서 사용 중이면 기본 글꼴로 돌아갑니다."
    ],
    "恢复默认设置？": [
      "Restore default settings?",
      "既定の設定に戻しますか？",
      "기본 설정을 복원할까요?"
    ],
    "恢复个性化设置，保留 API Key、翻译缓存、缓存管理设置及已导入的数据。": [
      "Restore preferences and keep API keys, translation caches, cache settings, and imported data.",
      "設定を既定値に戻し、API キー、翻訳キャッシュ、キャッシュ設定、インポートしたデータは保持します。",
      "환경설정을 복원하고 API 키, 번역 캐시, 캐시 관리 설정 및 가져온 데이터는 유지합니다."
    ],
    "翻译设置、字幕样式及其他个性化偏好将恢复为默认值。": [
      "Translation settings, subtitle styles, and other preferences will return to their defaults.",
      "翻訳設定、字幕スタイル、その他の設定を既定値に戻します。",
      "번역 설정, 자막 스타일 및 기타 환경설정을 기본값으로 복원합니다."
    ],
    "API Key、翻译缓存、缓存管理设置及已导入的数据将保留。": [
      "API keys, translation caches, cache settings, and imported data will be kept.",
      "API キー、翻訳キャッシュ、キャッシュ設定、インポートしたデータは保持されます。",
      "API 키, 번역 캐시, 캐시 관리 설정 및 가져온 데이터는 유지됩니다."
    ],
    已恢复默认设置: [
      "Default settings restored",
      "既定の設定に戻しました",
      "기본 설정을 복원했습니다"
    ],
    "恢复设置失败，请重试。": [
      "Could not restore settings. Try again.",
      "設定を復元できませんでした。もう一度お試しください。",
      "설정을 복원하지 못했습니다. 다시 시도하세요."
    ],
    "部分设置未能恢复，请重试。": [
      "Some settings could not be restored. Try again.",
      "一部の設定を復元できませんでした。もう一度お試しください。",
      "일부 설정을 복원하지 못했습니다. 다시 시도하세요."
    ],
    "无法确认恢复结果，请重试。": [
      "Could not confirm the restore. Try again.",
      "復元結果を確認できませんでした。もう一度お試しください。",
      "복원 결과를 확인하지 못했습니다. 다시 시도하세요."
    ],
    设置页面宽度: ["Settings page width", "設定ページの幅", "설정 페이지 너비"],
    社区帖子翻译: ["Community post translation", "コミュニティ投稿の翻訳", "커뮤니티 게시물 번역"],
    社区帖子: ["Community posts", "コミュニティ投稿", "커뮤니티 게시물"],
    在原文下方显示译文: [
      "Show translation below original",
      "原文の下に翻訳を表示",
      "원문 아래에 번역 표시"
    ],
    直接覆盖原文: ["Replace original text", "原文を置き換える", "원문 바꾸기"],
    每次翻译帖子数量: ["Posts per translation", "一度に翻訳する投稿数", "한 번에 번역할 게시물 수"],
    "YTT 字幕翻译": ["YTT Subtitle Translation", "YTT 字幕翻訳", "YTT 자막 번역"],
    字幕翻译: ["Subtitle translation", "字幕翻訳", "자막 번역"],
    "YTT 字幕控制面板": ["YTT Subtitle Controls", "YTT 字幕コントロール", "YTT 자막 제어"],
    字幕控制面板: ["Subtitle controls", "字幕コントロール", "자막 제어"],
    关闭控制面板: ["Close subtitle controls", "字幕コントロールを閉じる", "자막 제어 닫기"],
    基本设置: ["Basic settings", "基本設定", "기본 설정"],
    开启字幕翻译: ["Translate subtitles", "字幕を翻訳", "자막 번역 켜기"],
    "节省 Token": ["Save tokens", "トークンを節約", "토큰 절약"],
    双语字幕: ["Bilingual subtitles", "二言語字幕", "이중 언어 자막"],
    翻译进度: ["Translation progress", "翻訳の進行状況", "번역 진행률"],
    "正在检测字幕状态…": ["Checking subtitle status…", "字幕の状態を確認中…", "자막 상태 확인 중…"],
    "尚未配置 API Key。": [
      "API key is missing.",
      "API キーが設定されていません。",
      "API 키가 설정되지 않았습니다."
    ],
    打开扩展设置: ["Open extension settings", "拡張機能の設定を開く", "확장 프로그램 설정 열기"],
    字幕操作: ["Subtitle actions", "字幕の操作", "자막 작업"],
    重新翻译当前视频: ["Retranslate this video", "この動画を再翻訳", "현재 동영상 다시 번역"],
    导出翻译字幕: ["Export translated subtitles", "翻訳字幕をエクスポート", "번역 자막 내보내기"],
    导出原字幕: ["Export original subtitles", "元の字幕をエクスポート", "원본 자막 내보내기"],
    字幕位置: ["Subtitle position", "字幕の位置", "자막 위치"],
    字幕来源: ["Subtitle source", "字幕ソース", "자막 소스"],
    无字幕: ["No subtitles", "字幕なし", "자막 없음"],
    未选择: ["Not selected", "未選択", "선택 안 됨"],
    读取中: ["Loading", "読み込み中", "불러오는 중"],
    读取失败: ["Load failed", "読み込み失敗", "불러오기 실패"],
    "YouTube 字幕": ["YouTube subtitles", "YouTube 字幕", "YouTube 자막"],
    无可用字幕: ["No subtitles available", "利用可能な字幕はありません", "사용 가능한 자막 없음"],
    "正在读取字幕列表…": [
      "Loading subtitle tracks…",
      "字幕リストを読み込み中…",
      "자막 목록 불러오는 중…"
    ],
    字幕列表读取失败: [
      "Failed to load subtitle tracks",
      "字幕リストの読み込みに失敗しました",
      "자막 목록을 불러오지 못했습니다"
    ],
    重试: ["Retry", "再試行", "다시 시도"],
    外部字幕: ["External subtitles", "外部字幕", "외부 자막"],
    内嵌字幕识别: ["Embedded subtitle OCR", "埋め込み字幕認識", "내장 자막 인식"],
    语音识别字幕: ["Speech recognition subtitles", "音声認識字幕", "음성 인식 자막"],
    未来开发: ["Coming soon", "今後開発予定", "추후 개발 예정"],
    选择字幕文件: ["Choose subtitle file", "字幕ファイルを選択", "자막 파일 선택"],
    替换字幕文件: ["Replace subtitle file", "字幕ファイルを置換", "자막 파일 교체"],
    "支持格式：SRT、VTT": [
      "Supported formats: SRT, VTT",
      "対応形式：SRT、VTT",
      "지원 형식: SRT, VTT"
    ],
    时间轴校准: ["Timeline sync", "タイムライン調整", "타임라인 동기화"],
    当前偏移量: ["Current offset", "現在のオフセット", "현재 오프셋"],
    重置偏移量: ["Reset offset", "オフセットをリセット", "오프셋 초기화"],
    移除字幕: ["Remove subtitles", "字幕を削除", "자막 제거"],
    "外部字幕文件选择与时间轴同步暂未接通，后续版本可用。": [
      "External subtitle file import and sync are not yet connected and will be available in a future update.",
      "外部字幕ファイルの読み込みと同期は未接続です。今後のアップデートで利用可能になります。",
      "외부 자막 파일 불러오기 및 동기화는 아직 연결되지 않았으며 추후 업데이트에서 제공됩니다."
    ],
    "切换 YouTube 原生字幕轨道失败，已保留当前轨道。": [
      "Failed to switch YouTube native subtitle track. Current track preserved.",
      "YouTube のネイティブ字幕トラックの切り替えに失敗しました。現在のトラックを維持します。",
      "YouTube 기본 자막 트랙 전환에 실패하여 현재 트랙을 유지합니다."
    ],
    字幕条数: ["Subtitle cues", "字幕数", "자막 수"],
    使用外部字幕: ["Use external subtitles", "外部字幕を使用", "외부 자막 사용"],
    "确定移除当前视频的外部字幕吗？": [
      "Remove external subtitles for this video?",
      "この動画の外部字幕を削除しますか？",
      "이 동영상의 외부 자막을 삭제할까요?"
    ],
    "将删除已保存的字幕文件、时间轴校准及对应译文缓存。": [
      "Saved subtitle file, timeline offset, and its translation cache will be deleted.",
      "保存された字幕ファイル、タイムライン調整、および翻訳キャッシュが削除されます。",
      "저장된 자막 파일, 타임라인 오프셋 및 번역 캐시가 삭제됩니다."
    ],
    确定移除: ["Remove", "削除する", "삭제"],
    "使用云端翻译模型时，待翻译的字幕文本（包括导入的本地字幕）将发送至所选翻译服务商；使用 Chrome 本地翻译时，翻译在本地完成。": [
      "When using a cloud translation model, subtitle text to be translated (including imported local subtitles) is sent to the selected provider; when using Chrome local translation, translation is performed locally.",
      "クラウド翻訳モデルを使用する場合、翻訳対象の字幕テキスト（インポートしたローカル字幕を含む）は選択した翻訳プロバイダーに送信されます。Chrome ローカル翻訳を使用する場合、翻訳はローカルで完了します。",
      "클라우드 번역 모델을 사용할 경우 번역할 자막 텍스트(가져온 로컬 자막 포함)가 선택한 번역 제공업체로 전송되며, Chrome 로컬 번역을 사용할 경우 번역이 로컬에서 완료됩니다."
    ],
    "字幕文件解码失败，请使用 UTF-8 或 UTF-16 编码。": [
      "Failed to decode subtitle file. Use UTF-8 or UTF-16 encoding.",
      "字幕ファイルのデコードに失敗しました。UTF-8 または UTF-16 を使用してください。",
      "자막 파일 디코딩에 실패했습니다. UTF-8 또는 UTF-16 인코딩을 사용하세요."
    ],
    "字幕文件过大（上限 2MB）。": [
      "Subtitle file is too large (2 MB limit).",
      "字幕ファイルが大きすぎます（上限 2MB）。",
      "자막 파일이 너무 큽니다(최대 2MB)."
    ],
    "字幕文件为空。": [
      "Subtitle file is empty.",
      "字幕ファイルが空です。",
      "자막 파일이 비어 있습니다."
    ],
    "字幕格式无效，仅支持 SRT 和 VTT。": [
      "Invalid subtitle format. Only SRT and VTT are supported.",
      "無効な字幕形式です。SRT と VTT のみ対応しています。",
      "잘못된 자막 형식입니다. SRT 및 VTT만 지원됩니다."
    ],
    "本地存储空间不足，无法保存外部字幕。": [
      "Insufficient local storage to save external subtitles.",
      "ローカルストレージ容量が不足しているため外部字幕を保存できません。",
      "로컬 저장 공간이 부족하여 외부 자막을 저장할 수 없습니다."
    ],
    "视频、播放列表及章节标题与频道名称": [
      "Video, playlist and chapter titles, and channel names",
      "動画・再生リスト・チャプターのタイトルとチャンネル名",
      "동영상·재생목록·챕터 제목 및 채널 이름"
    ],
    评论与回复: ["Comments and replies", "コメントと返信", "댓글 및 답글"],
    视频字幕与外部字幕译文: [
      "Video captions and external subtitle translations",
      "動画字幕と外部字幕の訳文",
      "동영상 자막 및 외부 자막 번역"
    ],
    "视频简介、播放列表简介、频道说明与社区帖子": [
      "Video and playlist descriptions, channel descriptions, and community posts",
      "動画・再生リストの説明、チャンネルの説明、コミュニティ投稿",
      "동영상 및 재생목록 설명, 채널 설명, 커뮤니티 게시물"
    ],
    "视频、播放列表及章节标题与频道名称由「缓存标题」控制。评论与回复由「缓存评论」控制。视频字幕与外部字幕译文由「缓存字幕」控制。视频简介、频道说明与社区帖子只受总开关控制。":
      [
        "Title caching covers video, playlist and chapter titles and channel names. Comment caching covers comments and replies. Subtitle caching covers video captions and external subtitle translations. Video and channel descriptions and community posts follow the main cache switch.",
        "タイトルキャッシュは動画・再生リスト・チャプターのタイトルとチャンネル名、コメントキャッシュはコメントと返信、字幕キャッシュは動画字幕と外部字幕の訳文に適用されます。動画・チャンネルの説明とコミュニティ投稿はキャッシュ全体の設定に従います。",
        "제목 캐시는 동영상·재생목록·챕터 제목 및 채널 이름에, 댓글 캐시는 댓글과 답글에, 자막 캐시는 동영상 자막과 외부 자막 번역에 적용됩니다. 동영상·채널 설명과 커뮤니티 게시물은 전체 캐시 설정을 따릅니다."
      ],
    "外部字幕译文与普通缓存使用相同的容量及清理策略设置，各自计算用量。": [
      "External subtitle translations and the general cache use the same capacity and eviction settings, with separate usage totals.",
      "外部字幕の訳文と通常のキャッシュは容量と削除方式の設定を共有し、使用量は個別に集計されます。",
      "외부 자막 번역과 일반 캐시는 용량 및 정리 설정을 공유하며 사용량은 따로 집계됩니다."
    ],
    "{0} 个文件，{1} 个视频关联（{2} MB）": [
      "{0} files, {1} video links ({2} MB)",
      "{0} ファイル、動画との関連付け {1} 件（{2} MB）",
      "파일 {0}개, 동영상 연결 {1}개({2} MB)"
    ],
    "{0} 条译文缓存（{1} MB）": [
      "{0} cached translations ({1} MB)",
      "キャッシュ済みの訳文 {0} 件（{1} MB）",
      "저장된 번역 {0}개({1} MB)"
    ],
    已保存文件: ["Saved files", "保存済みファイル", "저장된 파일"],
    外部译文缓存: ["External translation cache", "外部翻訳キャッシュ", "외부 번역 캐시"],
    清除外部译文: ["Clear external cache", "外部翻訳を削除", "외부 번역 삭제"],
    删除所有外部字幕: ["Delete all external files", "すべての外部字幕を削除", "모든 외부 자막 삭제"],
    "清除翻译缓存不会删除已导入的外部字幕文件。": [
      "Clearing translation cache does not delete imported external subtitle files.",
      "翻訳キャッシュを削除しても、インポートした外部字幕ファイルは削除されません。",
      "번역 캐시를 삭제해도 가져온 외부 자막 파일은 삭제되지 않습니다."
    ],
    "确定删除所有外部字幕文件吗？此操作将同时删除所有已保存的外部字幕文件、视频关联、时间轴校准参数以及对应的外部字幕译文缓存，且不可恢复。": [
      "Delete all external subtitle files? This permanently removes all saved files, video bindings, timeline offsets, and external translation cache.",
      "すべての外部字幕ファイルを削除しますか？保存済みファイル、動画との紐付け、タイムライン調整、および外部翻訳キャッシュがすべて完全に削除されます。",
      "모든 외부 자막 파일을 삭제하시겠습니까? 저장된 파일, 동영상 연결, 타임라인 오프셋 및 외부 번역 캐시가 모두 영구 삭제됩니다."
    ],
    重置位置: ["Reset position", "位置をリセット", "위치 초기화"],
    "水平位置 X": ["Horizontal position (X)", "水平位置 (X)", "가로 위치 (X)"],
    "垂直位置 Y": ["Vertical position (Y)", "垂直位置 (Y)", "세로 위치 (Y)"],
    字幕样式: ["Subtitle style", "字幕スタイル", "자막 스타일"],
    默认: ["Default", "デフォルト", "기본값"],
    自定义: ["Custom", "カスタム", "사용자 지정"],
    返回: ["Back", "戻る", "뒤로"],
    恢复默认: ["Restore defaults", "初期設定に戻す", "기본값 복원"],
    重置外观: ["Reset appearance", "外観をリセット", "모양 초기화"],
    实时预览: ["Live preview", "リアルタイムプレビュー", "실시간 미리보기"],
    "这是字幕外观预览。": [
      "This is a preview of your subtitle appearance.",
      "字幕の外観をプレビューしています。",
      "자막 모양 미리보기입니다."
    ],
    四语字幕效果预览: [
      "Subtitle preview in four languages",
      "4言語の字幕プレビュー",
      "4개 언어 자막 미리보기"
    ],
    "字幕效果预览 · 中 / 韩 / 英 / 日": [
      "Subtitle preview · ZH / KO / EN / JA",
      "字幕プレビュー · 中 / 韓 / 英 / 日",
      "자막 미리보기 · 중 / 한 / 영 / 일"
    ],
    预览背景: ["Preview background", "プレビューの背景", "미리보기 배경"],
    日本街景: ["Japanese street", "日本の街並み", "일본 거리"],
    海岸风景: ["Coastline", "海岸の風景", "해안 풍경"],
    字体: ["Font", "フォント", "글꼴"],
    系统无衬线: ["System sans-serif", "システムのサンセリフ", "시스템 산세리프"],
    衬线: ["Serif", "セリフ", "세리프"],
    字号: ["Font size", "文字サイズ", "글자 크기"],
    字重: ["Font weight", "文字の太さ", "글자 굵기"],
    常规: ["Regular", "標準", "보통"],
    中等: ["Medium", "ミディアム", "중간"],
    半粗: ["Semibold", "セミボールド", "약간 굵게"],
    粗体: ["Bold", "太字", "굵게"],
    黑色描边: ["Black outline", "黒い縁取り", "검은색 윤곽선"],
    关闭: ["Off", "なし", "끄기"],
    细: ["Thin", "細い", "얇게"],
    中: ["Medium", "中", "중간"],
    粗: ["Thick", "太い", "굵게"],
    透明黑框: ["Translucent black background", "半透明の黒背景", "반투명 검은색 배경"],
    浅: ["Light", "薄い", "연하게"],
    深: ["Dark", "濃い", "진하게"],
    字幕颜色: ["Subtitle color", "字幕の色", "자막 색상"],
    白色: ["White", "白", "흰색"],
    黄色: ["Yellow", "黄", "노란색"],
    浅蓝: ["Light blue", "水色", "하늘색"],
    柔和文字阴影: ["Soft text shadow", "文字に柔らかい影を付ける", "부드러운 글자 그림자"],
    "打开 / 关闭面板": [
      "Toggle subtitle controls",
      "字幕コントロールの表示を切り替え",
      "자막 제어 열기 / 닫기"
    ],
    当前只翻译了部分字幕: [
      "Subtitles are partially translated",
      "字幕は一部のみ翻訳済みです",
      "일부 자막만 번역되었습니다"
    ],
    导出已翻译部分: [
      "Export translated portion",
      "翻訳済みの部分をエクスポート",
      "번역된 부분 내보내기"
    ],
    翻译完整字幕后导出: [
      "Translate all subtitles and export",
      "すべての字幕を翻訳してエクスポート",
      "모든 자막을 번역한 후 내보내기"
    ],
    "等待进入 YouTube 视频页": [
      "Waiting for a YouTube video",
      "YouTube の動画ページを待機中",
      "YouTube 동영상 페이지 대기 중"
    ],
    正在等待播放器: ["Waiting for the player", "プレーヤーを待機中", "플레이어 대기 중"],
    正在读取字幕: ["Reading subtitles", "字幕を読み込み中", "자막 불러오는 중"],
    "无法连接 YouTube 播放器": [
      "Could not connect to the YouTube player",
      "YouTube プレーヤーに接続できませんでした",
      "YouTube 플레이어에 연결할 수 없습니다"
    ],
    "无法读取 YouTube 字幕": [
      "Could not read YouTube captions",
      "YouTube の字幕を読み込めませんでした",
      "YouTube 자막을 불러올 수 없습니다"
    ],
    字幕已准备: ["Subtitles ready", "字幕の準備完了", "자막 준비 완료"],
    翻译中: ["Translating", "翻訳中", "번역 중"],
    "翻译中…": ["Translating…", "翻訳中…", "번역 중…"],
    翻译频道: ["Translate channel", "チャンネル名を翻訳", "채널 이름 번역"],
    翻译说明: ["Translate description", "説明を翻訳", "설명 번역"],
    查看原文: ["Show original", "原文を表示", "원문 보기"],
    聊天发送前翻译: ["Translate message", "メッセージを翻訳", "메시지 번역", "翻译消息"],
    翻译目标语言: ["Target language", "翻訳先の言語", "번역 대상 언어"],
    已复制: ["Copied", "コピー済み", "복사됨"],
    重新复制: ["Retry copy", "コピーを再試行", "복사 다시 시도"],
    替换: ["Replace", "置き換え", "바꾸기"],
    填入: ["Insert", "入力", "입력"],
    恢复: ["Restore", "復元", "복원"],
    翻译并自动复制: ["Translate and copy", "翻訳してコピー", "번역 및 복사"],
    "无法写入输入框，请重试或手动复制。": [
      "Could not update the editor. Try again or copy the translation manually.",
      "入力欄を更新できませんでした。再試行するか、訳文を手動でコピーしてください。",
      "입력란을 업데이트할 수 없습니다. 다시 시도하거나 번역을 직접 복사하세요."
    ],
    恢复原文: ["Restore original", "原文に戻す", "원문 복원"],
    译文: ["Translation", "翻訳文", "번역문"],
    展开译文: ["Expand translation", "翻訳文を展開", "번역 펼치기"],
    "无法替换，请复制译文后手动粘贴。": [
      "Can’t replace this draft. Copy and paste instead.",
      "下書きを置き換えられません。コピーして貼り付けてください。",
      "초안을 바꿀 수 없습니다. 복사하여 붙여넣으세요."
    ],
    "复制失败。可以选中译文手动复制。": [
      "Copy failed. You can select and copy the translation.",
      "コピーに失敗しました。翻訳文を選択してコピーできます。",
      "복사에 실패했습니다. 번역문을 선택해 복사할 수 있습니다."
    ],
    "聊天原文过长，请精简后重试。": [
      "The draft is too long. Shorten it and try again.",
      "下書きが長すぎます。短くしてから再試行してください。",
      "초안이 너무 깁니다. 줄인 후 다시 시도하세요."
    ],
    查看译文: ["Show translation", "翻訳を表示", "번역 보기"],
    显示译文: ["Show translation", "翻訳を表示", "번역 보기"],
    收起译文: ["Hide translation", "翻訳を閉じる", "번역 숨기기"],
    收起: ["Show less", "一部を表示", "간략히"],
    查看简介原文: ["Show original", "原文を表示", "원문 보기"],
    显示简介译文: ["Show translation", "翻訳を表示", "번역 보기"],
    视频简介翻译完成: [
      "Video description translated",
      "動画の説明を翻訳しました",
      "동영상 설명을 번역했습니다"
    ],
    视频简介已翻译: [
      "Video description already translated",
      "動画の説明は翻訳済みです",
      "동영상 설명이 이미 번역되었습니다"
    ],
    视频简介无需翻译: [
      "Video description needs no translation",
      "動画の説明は翻訳不要です",
      "동영상 설명은 번역이 필요하지 않습니다"
    ],
    展开简介后自动翻译: [
      "Expand the description to translate it",
      "説明を開くと自動で翻訳します",
      "설명을 펼치면 자동으로 번역합니다"
    ],
    视频简介翻译失败: [
      "Could not translate the video description",
      "動画の説明を翻訳できませんでした",
      "동영상 설명을 번역하지 못했습니다"
    ],
    简介预览已翻译: [
      "Description preview translated",
      "概要のプレビューを翻訳しました",
      "설명 미리보기를 번역했습니다"
    ],
    暂时无法显示简介译文: [
      "Description translation is temporarily unavailable to display",
      "概要の翻訳を現在表示できません",
      "설명 번역을 지금 표시할 수 없습니다"
    ],
    名称无需翻译: [
      "The name needs no translation",
      "翻訳不要のチャンネル名です",
      "번역이 필요 없는 이름입니다"
    ],
    "请先配置 API Key": [
      "Set up your API key first",
      "先に API キーを設定してください",
      "먼저 API 키를 설정하세요"
    ],
    "翻译失败，请重试": [
      "Translation failed. Try again.",
      "翻訳できませんでした。再試行してください。",
      "번역에 실패했습니다. 다시 시도하세요."
    ],
    翻译完成: ["Translation complete", "翻訳完了", "번역 완료"],
    正在重试: ["Retrying", "再試行中", "다시 시도 중"],
    翻译已停止: ["Translation stopped", "翻訳を停止しました", "번역이 중지되었습니다"],
    翻译失败: ["Translation failed", "翻訳できませんでした", "번역에 실패했습니다"],
    "尚未配置 API Key": [
      "API key is missing",
      "API キーが未設定です",
      "API 키가 설정되지 않았습니다"
    ],
    "DeepSeek API Key 无效": [
      "Invalid DeepSeek API key",
      "DeepSeek API キーが無効です",
      "DeepSeek API 키가 유효하지 않습니다"
    ],
    "API Key 无效": ["Invalid API key", "API キーが無効です", "API 키가 유효하지 않습니다"],
    请求过于频繁: ["Too many requests", "リクエストが多すぎます", "요청이 너무 많습니다"],
    "DeepSeek 请求过于频繁": [
      "DeepSeek rate limit reached",
      "DeepSeek の利用上限に達しました",
      "DeepSeek 요청 한도에 도달했습니다"
    ],
    网络不可用: [
      "Network unavailable",
      "ネットワークに接続できません",
      "네트워크에 연결할 수 없습니다"
    ],
    "DeepSeek 请求超时": [
      "DeepSeek request timed out",
      "DeepSeek へのリクエストがタイムアウトしました",
      "DeepSeek 요청 시간이 초과되었습니다"
    ],
    "DeepSeek 服务暂时不可用": [
      "DeepSeek is temporarily unavailable",
      "DeepSeek は一時的に利用できません",
      "DeepSeek를 일시적으로 사용할 수 없습니다"
    ],
    "部分字幕翻译失败，可重新翻译": [
      "Some subtitles failed to translate. You can retry.",
      "一部の字幕を翻訳できませんでした。再翻訳できます。",
      "일부 자막 번역에 실패했습니다. 다시 번역할 수 있습니다."
    ],
    "等待开启 YouTube 字幕": [
      "Waiting for YouTube captions to be enabled",
      "YouTube の字幕をオンにしてください",
      "YouTube 자막을 켜 주세요"
    ],
    "字幕会话已变化，请重新导出": [
      "The subtitle session changed. Export again.",
      "字幕セッションが変わりました。もう一度エクスポートしてください。",
      "자막 세션이 변경되었습니다. 다시 내보내 주세요."
    ],
    "字幕外观保存失败，请重试": [
      "Could not save subtitle appearance. Try again.",
      "字幕の外観を保存できませんでした。再試行してください。",
      "자막 모양을 저장하지 못했습니다. 다시 시도해 주세요."
    ],
    "当前页面不是 YouTube 视频页": [
      "This page is not a YouTube video",
      "現在のページは YouTube の動画ページではありません",
      "현재 페이지는 YouTube 동영상 페이지가 아닙니다"
    ],
    正在准备完整字幕: ["Preparing full subtitles", "すべての字幕を準備中", "전체 자막 준비 중"],
    原字幕已是目标语言: [
      "Original subtitles already match the target language",
      "元の字幕はすでに翻訳先の言語です",
      "원본 자막이 이미 대상 언어로 되어 있습니다"
    ],
    "已准备至 {0}": ["Ready up to {0}", "{0} まで準備完了", "{0}까지 준비됨"],
    "已检测到 YouTube 视频": [
      "YouTube video detected",
      "YouTube 動画を検出しました",
      "YouTube 동영상을 감지했습니다"
    ],
    未知语言: ["Unknown language", "言語不明", "알 수 없는 언어"],
    无法连接当前视频: [
      "Could not connect to the current video",
      "現在の動画に接続できません",
      "현재 동영상에 연결할 수 없습니다"
    ],
    翻译字幕已导出: [
      "Translated subtitles exported",
      "翻訳字幕をエクスポートしました",
      "번역 자막을 내보냈습니다"
    ],
    导出翻译字幕失败: [
      "Could not export translated subtitles",
      "翻訳字幕をエクスポートできませんでした",
      "번역 자막을 내보내지 못했습니다"
    ],
    无法打开扩展设置: [
      "Could not open extension settings",
      "拡張機能の設定を開けませんでした",
      "확장 프로그램 설정을 열 수 없습니다"
    ],
    设置保存失败: [
      "Could not save settings",
      "設定を保存できませんでした",
      "설정을 저장하지 못했습니다"
    ],
    已开始重新翻译: ["Retranslation started", "再翻訳を開始しました", "다시 번역을 시작했습니다"],
    无法重新翻译当前视频: [
      "Could not retranslate this video",
      "この動画を再翻訳できませんでした",
      "현재 동영상을 다시 번역할 수 없습니다"
    ],
    原字幕已导出: [
      "Original subtitles exported",
      "元の字幕をエクスポートしました",
      "원본 자막을 내보냈습니다"
    ],
    导出原字幕失败: [
      "Could not export original subtitles",
      "元の字幕をエクスポートできませんでした",
      "원본 자막을 내보내지 못했습니다"
    ],
    设置读取失败: [
      "Could not load settings",
      "設定を読み込めませんでした",
      "설정을 불러오지 못했습니다"
    ],
    "字幕语言已切换 · 正在重新翻译…": [
      "Subtitle language changed · Retranslating…",
      "字幕の言語が変わりました · 再翻訳中…",
      "자막 언어 변경됨 · 다시 번역 중…"
    ],
    "YouTube Translation Tool 设置": [
      "YouTube Translation Tool Settings",
      "YouTube Translation Tool 設定",
      "YouTube Translation Tool 설정"
    ],
    通用设置: ["General settings", "一般設定", "일반 설정"],
    "YouTube 界面": ["YouTube interface", "YouTube の表示", "YouTube 인터페이스"],
    "隐藏首页 Shorts": ["Hide Shorts on Home", "ホームのショートを非表示", "홈에서 Shorts 숨기기"],
    "隐藏首页的 Shorts 推荐区域及短视频卡片。": [
      "Hide Shorts shelves and individual Shorts on the Home page.",
      "ホームのショート動画一覧と個別カードを非表示にします。",
      "홈의 Shorts 추천 영역과 개별 동영상 카드를 숨깁니다."
    ],
    "隐藏侧边栏 Shorts": [
      "Hide Shorts in the sidebar",
      "サイドバーのショートを非表示",
      "사이드바에서 Shorts 숨기기"
    ],
    "隐藏左侧导航栏中的 Shorts 入口。": [
      "Hide the Shorts entry in the left navigation.",
      "左側のナビゲーションにあるショートへのリンクを非表示にします。",
      "왼쪽 탐색 메뉴의 Shorts 항목을 숨깁니다."
    ],
    悬浮翻译按钮: ["Floating translate button", "フローティング翻訳ボタン", "플로팅 번역 버튼"],
    自动淡化悬浮按钮: [
      "Auto-dim floating translate button",
      "フローティング翻訳ボタンを自動で薄くする",
      "플로팅 번역 버튼 자동 흐리게"
    ],
    评论翻译设置: ["Comment translation settings", "コメント翻訳設定", "댓글 번역 설정"],
    评论发布翻译: ["Comment draft translation", "コメント投稿用翻訳", "게시할 댓글 번역"],
    聊天自动翻译: ["Automatic chat translation", "チャットの自動翻訳", "채팅 자동 번역"],
    开启聊天自动翻译: [
      "Turn on automatic chat translation",
      "チャットの自動翻訳をオンにする",
      "채팅 자동 번역 켜기"
    ],
    关闭聊天自动翻译: [
      "Turn off automatic chat translation",
      "チャットの自動翻訳をオフにする",
      "채팅 자동 번역 끄기"
    ],
    直播实时聊天翻译: [
      "Live chat real-time translation",
      "ライブチャットのリアルタイム翻訳",
      "실시간 채팅 번역"
    ],
    默认开启实时聊天翻译: [
      "Turn on real-time chat translation by default",
      "リアルタイムチャット翻訳をデフォルトでオンにする",
      "실시간 채팅 번역 기본으로 켜기"
    ],
    "Chrome 本地语言包": [
      "Chrome local language packs",
      "Chrome のローカル言語パック",
      "Chrome 로컬 언어 팩"
    ],
    "管理 Chrome 本地翻译语言包。": [
      "Manage Chrome's local translation language packs.",
      "Chrome のローカル翻訳用言語パックを管理します。",
      "Chrome 로컬 번역 언어 팩을 관리합니다."
    ],
    "管理语言包 ↗": ["Manage language packs ↗", "言語パックを管理 ↗", "언어 팩 관리 ↗"],
    "当前 Chrome 无法打开本地语言包管理页面。": [
      "This version of Chrome couldn't open the local language pack manager.",
      "この Chrome ではローカル言語パック管理ページを開けませんでした。",
      "현재 Chrome에서 로컬 언어 팩 관리 페이지를 열 수 없습니다."
    ],
    "使用 Chrome 内置本地 Translator API 翻译直播聊天室接收消息，不消耗 DeepSeek 配额。": [
      "Translate incoming live chat messages locally with Chrome's built-in Translator API without using DeepSeek quota.",
      "Chrome 内蔵のローカル Translator API でライブチャット受信メッセージを翻訳します（DeepSeek の利用枠は消費しません）。",
      "DeepSeek 할당량을 소모하지 않고 Chrome 내장 로컬 Translator API로 실시간 채팅 수신 메시지를 번역합니다."
    ],
    每次翻译评论数量: ["Comments per batch", "1回に翻訳するコメント数", "한 번에 번역할 댓글 수"],
    翻译显示方式: ["Translation display", "翻訳の表示方法", "번역 표시 방식"],
    直接覆盖原评论: ["Replace original comment", "元のコメントを置き換える", "원본 댓글 대체"],
    在原评论下方显示翻译: [
      "Show below original comment",
      "元のコメントの下に翻訳を表示",
      "원본 댓글 아래에 번역 표시"
    ],
    "隐藏 YouTube 自带翻译按钮": [
      "Hide YouTube’s built-in translate button",
      "YouTube 標準の翻訳ボタンを非表示にする",
      "YouTube 기본 번역 버튼 숨기기"
    ],
    跟随系统: ["Follow system", "システムに合わせる", "시스템 설정 따르기"],
    浅色模式: ["Light mode", "ライトモード", "라이트 모드"],
    深色模式: ["Dark mode", "ダークモード", "다크 모드"],
    翻译模型: ["Translation model", "翻訳モデル", "번역 모델"],
    自动翻译间隔: ["Auto-translation interval", "自動翻訳の間隔", "자동 번역 간격"],
    "{seconds} 秒": ["{seconds} s", "{seconds} 秒", "{seconds}초"],
    "检查新聊天消息的时间间隔，仅翻译尚未处理的消息。": [
      "How often to check for new chat messages. Only unprocessed messages are translated.",
      "新着チャットを確認する間隔です。未処理のメッセージだけを翻訳します。",
      "새 채팅 메시지를 확인하는 간격입니다. 처리되지 않은 메시지만 번역합니다."
    ],
    翻译引擎: ["Translation engine", "翻訳エンジン", "번역 엔진"],
    "Chrome 本地翻译": ["Chrome on-device", "Chrome ローカル翻訳", "Chrome 로컬 번역"],
    "在设备端翻译，不消耗云端 API 额度。": [
      "Translates on your device without using cloud API quota.",
      "端末上で翻訳し、クラウド API の利用枠を消費しません。",
      "기기에서 번역하며 클라우드 API 한도를 사용하지 않습니다."
    ],
    "实时聊天翻译可能产生较多 API 请求及费用。": [
      "Live translation can generate many API requests and charges.",
      "ライブ翻訳では API リクエストや料金が増えることがあります。",
      "실시간 번역은 많은 API 요청과 비용을 발생시킬 수 있습니다."
    ],
    "全局选择的引擎尚未接入，直播接收翻译不可用。": [
      "The global engine is unavailable for live chat.",
      "選択した全体設定のエンジンはライブチャットに対応していません。",
      "전역에서 선택한 엔진은 실시간 채팅에서 사용할 수 없습니다."
    ],
    跟随全局设置: ["Use global setting", "全体設定に従う", "전역 설정 따르기"],
    "当前保存的模型不可用，请选择可用的翻译模型。": [
      "The saved model is unavailable. Choose an available translation model.",
      "保存されているモデルは利用できません。利用可能な翻訳モデルを選択してください。",
      "저장된 모델을 사용할 수 없습니다. 사용 가능한 번역 모델을 선택하세요."
    ],
    "此引擎暂未接入，请选择 DeepSeek 或 Chrome 本地翻译。": [
      "This engine is not available yet. Choose DeepSeek or Chrome on-device.",
      "このエンジンは未対応です。DeepSeek または Chrome ローカル翻訳を選択してください。",
      "아직 지원되지 않는 엔진입니다. DeepSeek 또는 Chrome 로컬 번역을 선택하세요."
    ],
    视频简介翻译: ["Translate video descriptions", "動画の説明を翻訳", "동영상 설명 번역"],
    点击悬浮按钮时同时翻译视频简介: [
      "Also translate the video description when you click the floating button",
      "フローティングボタンを押すと動画の説明も翻訳します",
      "플로팅 버튼을 누르면 동영상 설명도 번역합니다"
    ],
    标题翻译设置: ["Title translation settings", "タイトル翻訳設定", "제목 번역 설정"],
    翻译播放页主标题: [
      "Translate the current video title",
      "再生中の動画タイトルを翻訳",
      "현재 동영상 제목 번역"
    ],
    翻译右侧推荐标题: [
      "Translate recommended video titles",
      "おすすめ動画のタイトルを翻訳",
      "추천 동영상 제목 번역"
    ],
    每次翻译标题数量上限: [
      "Maximum titles per click",
      "1 回あたりの翻訳タイトル数の上限",
      "클릭당 최대 번역 제목 수"
    ],
    翻译缓存: ["Translation cache", "翻訳キャッシュ", "번역 캐시"],
    启用翻译缓存: ["Enable translation cache", "翻訳キャッシュを有効にする", "번역 캐시 켜기"],
    最大缓存容量: ["Maximum cache size", "キャッシュの最大容量", "최대 캐시 용량"],
    缓存标题: ["Cache titles", "タイトルをキャッシュ", "제목 캐시"],
    缓存评论: ["Cache comments", "コメントをキャッシュ", "댓글 캐시"],
    缓存字幕: ["Cache subtitles", "字幕をキャッシュ", "자막 캐시"],
    自动清理策略: ["Automatic cleanup", "自動削除ポリシー", "자동 정리 정책"],
    "最近最少使用（LRU）": [
      "Least recently used (LRU)",
      "最終使用順（LRU）",
      "최근 미사용 순서 (LRU)"
    ],
    "先进先出（FIFO）": ["First in, first out (FIFO)", "先入れ先出し（FIFO）", "선입선출 (FIFO)"],
    "—— 优先删除最久没查看的译文": [
      "— Remove the least recently viewed translations first",
      "— 最後に閲覧してから最も時間が経った翻訳を優先して削除",
      "— 가장 오래 보지 않은 번역부터 삭제"
    ],
    "—— 优先删除最早保存的译文": [
      "— Remove the earliest saved translations first",
      "— 最も早く保存された翻訳を優先して削除",
      "— 가장 먼저 저장한 번역부터 삭제"
    ],
    缓存使用情况: ["Cache usage", "キャッシュ使用状況", "캐시 사용량"],
    "已使用 {0}%": ["{0}% used", "{0}% 使用中", "{0}% 사용 중"],
    "剩余 {0} MB": ["{0} MB remaining", "残り {0} MB", "{0} MB 남음"],
    已启用缓存类型: ["Enabled cache types", "有効なキャッシュの種類", "활성 캐시 유형"],
    清除所有已保存的译文: [
      "Remove all saved translations",
      "保存済みの翻訳をすべて削除",
      "저장된 번역 모두 삭제"
    ],
    标题: ["Titles", "タイトル", "제목"],
    评论: ["Comments", "コメント", "댓글"],
    字幕: ["Subtitles", "字幕", "자막"],
    "、": [", ", "、", ", "],
    无: ["None", "なし", "없음"],
    "确定清空所有翻译缓存吗？": [
      "Clear all translation cache?",
      "翻訳キャッシュをすべて消去しますか？",
      "모든 번역 캐시를 지우시겠습니까?"
    ],
    清空缓存: ["Clear cache", "キャッシュを消去", "캐시 지우기"],
    "已清除外部字幕译文。": [
      "External subtitle translations cleared.",
      "外部字幕の訳文を削除しました。",
      "외부 자막 번역을 지웠습니다."
    ],
    "清除外部字幕译文失败。": [
      "Could not clear external subtitle translations.",
      "外部字幕の訳文を削除できませんでした。",
      "외부 자막 번역을 지우지 못했습니다."
    ],
    "已删除所有外部字幕文件。": [
      "All external subtitle files deleted.",
      "外部字幕ファイルをすべて削除しました。",
      "외부 자막 파일을 모두 삭제했습니다."
    ],
    "externalSubtitles.deleteAllFailed": [
      "Could not delete external subtitle files.",
      "外部字幕ファイルを削除できませんでした。",
      "외부 자막 파일을 삭제하지 못했습니다.",
      "删除外部字幕文件失败。"
    ],
    "操作超时，无法确认外部字幕清理结果。": [
      "The request timed out. The external subtitle cleanup result is unconfirmed.",
      "操作がタイムアウトし、外部字幕の削除結果を確認できませんでした。",
      "요청 시간이 초과되어 외부 자막 정리 결과를 확인할 수 없습니다."
    ],
    清空缓存失败: [
      "Could not clear the cache",
      "キャッシュを消去できませんでした",
      "캐시를 지우지 못했습니다"
    ],
    无法读取缓存用量: [
      "Cache usage unavailable",
      "キャッシュ使用量を取得できません",
      "캐시 사용량을 가져올 수 없음"
    ],
    "已使用 {0} MB": ["{0} MB used", "{0} MB 使用中", "{0} MB 사용 중"],
    "此模型暂未接入，请选择 DeepSeek 进行翻译。": [
      "This model is not available yet. Select DeepSeek to translate.",
      "このモデルはまだ利用できません。翻訳するには DeepSeek を選択してください。",
      "이 모델은 아직 지원되지 않습니다. 번역하려면 DeepSeek를 선택하세요."
    ],
    暂未接入: ["Not yet available", "未対応", "아직 지원되지 않음"],
    删除: ["Delete", "削除", "삭제"],
    已配置: ["Configured", "設定済み", "설정됨"],
    未配置: ["Not configured", "未設定", "설정되지 않음"],
    "API Key 状态读取失败": [
      "Could not read API key status",
      "API キーの状態を取得できませんでした",
      "API 키 상태를 읽지 못했습니다"
    ],
    "API Key 删除失败": [
      "Could not delete API key",
      "API キーを削除できませんでした",
      "API 키를 삭제하지 못했습니다"
    ],
    "API Key 保存失败": [
      "Could not save API key",
      "API キーを保存できませんでした",
      "API 키를 저장하지 못했습니다"
    ],
    本地翻译: ["On-device", "ローカル翻訳", "로컬 번역"],
    暂不可用: ["Unavailable", "利用不可", "사용 불가"],
    "获取 API Key ↗": ["Get API key ↗", "API キーを取得 ↗", "API 키 발급 ↗"],
    测试模型: ["Test model", "テストモデル", "테스트 모델"],
    检查连接: ["Check connection", "接続を確認", "연결 확인"],
    测试生成: ["Test generation", "生成テスト", "생성 테스트"],
    "测试连接仅检查凭据与模型可访问性；点击「测试生成」会发送极短文本并可能产生少量 API 费用。": [
      "Check connection only verifies credentials and model access; Test generation sends a tiny text prompt and may incur API charges.",
      "「接続を確認」は認証情報とモデルへのアクセスのみを確認します。「生成テスト」は短いテキストを送信するため、少額の API 料金が発生する場合があります。",
      "연결 확인은 자격 증명과 모델 접근성만 검사합니다. 생성 테스트는 짧은 텍스트를 전송하며 소액의 API 비용이 발생할 수 있습니다."
    ],
    "Gemini 翻译会将必要文本发送至 Google 服务器处理，并按您的 API 账户产生费用。": [
      "Gemini sends required text to Google servers for processing and bills your API account.",
      "Gemini は必要なテキストを Google サーバーに送信して処理し、API アカウントに課金されます。",
      "Gemini는 필요한 텍스트를 Google 서버로 전송하여 처리하며 API 계정에 비용이 청구됩니다."
    ],
    "已连接（模型可访问）": [
      "Connected (model accessible)",
      "接続済み（モデル利用可能）",
      "연결됨(모델 접근 가능)"
    ],
    生成测试通过: [
      "Generation test passed",
      "生成テストに成功しました",
      "생성 테스트 통과"
    ],
    连接测试失败: [
      "Connection test failed",
      "接続テストに失敗しました",
      "연결 테스트 실패"
    ],
    "请先配置 Gemini API Key": [
      "Configure Gemini API key first",
      "先に Gemini API キーを設定してください",
      "먼저 Gemini API 키를 설정하세요"
    ],
    "Gemini API Key 无效或权限不足": [
      "Invalid Gemini API key or insufficient permissions",
      "Gemini API キーが無効か権限が不足しています",
      "Gemini API 키가 잘못되었거나 권한이 부족합니다"
    ],
    模型不存在或暂不可用: [
      "Model does not exist or is unavailable",
      "モデルが存在しないか利用できません",
      "모델이 존재하지 않거나 사용할 수 없습니다"
    ],
    请求受限或配额不足: [
      "Rate limited or quota exceeded",
      "リクエスト制限またはクォータ超過です",
      "요청 제한 또는 할당량 초과입니다"
    ],
    云端服务暂不可用: [
      "Cloud service unavailable",
      "クラウドサービスを利用できません",
      "클라우드 서비스를 사용할 수 없습니다"
    ],
    网络请求失败: ["Network request failed", "ネットワークエラー", "네트워크 요청 실패"],
    请求超时: ["Request timed out", "リクエストがタイムアウトしました", "요청 시간이 초과되었습니다"],
    通用: ["General", "一般", "일반"],
    "noun.translation": ["Translation", "翻訳", "번역", "翻译"],
    页面翻译: ["Page translation", "ページ翻訳", "페이지 번역"],
    评论与交流: ["Comments & chat", "コメントと交流", "댓글 및 소통"],
    直播与回放: ["Live & replay", "ライブとリプレイ", "실시간 및 다시보기"],
    数据与管理: ["Data & management", "データと管理", "데이터 및 관리"],
    帮助: ["Help", "ヘルプ", "도움말"],
    关于: ["About", "情報", "정보"],
    切换至旧版设置: ["Switch to legacy settings", "旧設定に切り替え", "이전 설정으로 전환"],
    返回新版设置: ["Back to new settings", "新設定に戻る", "새 설정으로 돌아가기"],
    "← 返回": ["← Back", "← 戻る", "← 뒤로"],
    服务商与凭据: ["Providers & credentials", "プロバイダーと認証情報", "제공업체 및 자격 증명"],
    开发者工具: ["Developer tools", "開発者ツール", "개발자 도구"],
    高级模式: ["Advanced mode", "詳細モード", "고급 모드"],
    开发者模式: ["Developer mode", "開発者モード", "개발자 모드"],
    "打开诊断工具 →": ["Open diagnostics →", "診断ツールを開く →", "진단 도구 열기 →"],
    "管理服务商 →": ["Manage providers →", "プロバイダーを管理 →", "제공업체 관리 →"],
    智能分段省流: ["Smart segmented streaming", "スマート分割省データ", "스마트 분할 절약"],
    "仅提前翻译当前播放位置后 90 秒，减少 Token 消耗": [
      "Translate only 90 seconds ahead of playback to reduce token usage",
      "再生位置から先の90秒間のみ翻訳し、トークン消費を抑えます",
      "재생 위치 90초 앞까지만 번역하여 토큰 사용량을 줄입니다"
    ],
    全局默认翻译模型: ["Global default model", "グローバル既定モデル", "전역 기본 번역 모델"],
    全局默认目标语言: [
      "Global default target language",
      "グローバル既定の対象言語",
      "전역 기본 대상 언어"
    ],
    使用全局翻译目标语言: [
      "Uses the global translation target language",
      "翻訳先にはグローバル設定の言語を使用します",
      "전체 번역 대상 언어를 사용합니다"
    ],
    "适用于所有阅读类翻译，发送前翻译语言单独选择。": [
      "Applies to all reading translations. Choose the language for draft translations separately.",
      "閲覧時の翻訳すべてに適用されます。送信前の翻訳先言語は別に選択します。",
      "모든 읽기 번역에 적용됩니다. 전송 전 번역 언어는 별도로 선택합니다."
    ],
    评论发送前默认目标语言: [
      "Comment draft target language",
      "コメント送信前の既定言語",
      "댓글 작성 기본 대상 언어"
    ],
    直播发送前默认目标语言: [
      "Live chat draft target language",
      "ライブ送信前の既定言語",
      "실시간 채팅 작성 기본 대상 언어"
    ],
    悬浮按钮位置已重置: [
      "Floating button position reset",
      "フローティングボタンの位置をリセットしました",
      "플로팅 버튼 위치가 초기화되었습니다"
    ],
    悬浮按钮位置重置失败: [
      "Failed to reset floating button position",
      "フローティングボタンの位置をリセットできませんでした",
      "플로팅 버튼 위치 초기화에 실패했습니다"
    ],
    读取日志: ["Read logs", "ログを読み込む", "로그 읽기"],
    清空日志: ["Clear logs", "ログを消去", "로그 지우기"],
    暂无诊断日志: ["No diagnostic logs", "診断ログはありません", "진단 로그가 없습니다"],
    日志已清空: ["Logs cleared", "ログを消去しました", "로그를 지웠습니다"],
    清空日志失败: ["Failed to clear logs", "ログを消去できませんでした", "로그 지우기에 실패했습니다"],
    无法读取诊断日志: [
      "Could not read diagnostic logs",
      "診断ログを読み込めませんでした",
      "진단 로그를 읽을 수 없습니다"
    ],
    "未检测到 YouTube 标签页": [
      "No YouTube tab detected",
      "YouTube タブが見つかりません",
      "YouTube 탭이 감지되지 않았습니다"
    ],
    "共 {0} 条日志": ["{0} log entries", "{0} 件のログ", "로그 {0}개"],
    语言与外观: ["Language & appearance", "言語と外観", "언어 및 모양"],
    悬浮按钮: ["Floating button", "フローティングボタン", "플로팅 버튼"],
    宽屏布局: ["Wide layout", "ワイドレイアウト", "넓은 화면 레이아웃"],
    "充分利用窗口可用空间。": [
      "Use the available window space.",
      "ウィンドウの表示領域を広く使います。",
      "창의 사용 가능한 공간을 활용합니다."
    ],
    "1. 在「翻译服务」中配置 DeepSeek 或 Google Gemini API Key，也可选择 Chrome 本地翻译并管理语言包。":
      [
        "1. In Translation services, configure a DeepSeek or Google Gemini API key, or choose Chrome on-device translation and manage language packs.",
        "1. 「翻訳サービス」で DeepSeek または Google Gemini の API キーを設定するか、Chrome ローカル翻訳を選んで言語パックを管理します。",
        "1. ‘번역 서비스’에서 DeepSeek 또는 Google Gemini API 키를 설정하거나 Chrome 로컬 번역을 선택하고 언어 팩을 관리하세요."
      ],
    "在「翻译服务」中展开 DeepSeek，填写并保存 API Key，再使用「检查连接」验证凭据。凭据仅保存在本地受信任的扩展存储中。":
      [
        "In Translation services, expand DeepSeek, enter and save the API key, and use Check connection to verify it. Credentials are kept in trusted local extension storage.",
        "「翻訳サービス」で DeepSeek を展開し、API キーを入力して保存します。「接続を確認」で認証情報を確認できます。認証情報は信頼されたローカルの拡張機能ストレージに保存されます。",
        "‘번역 서비스’에서 DeepSeek를 펼쳐 API 키를 입력하고 저장한 뒤 ‘연결 확인’으로 확인하세요. 자격 증명은 신뢰할 수 있는 로컬 확장 프로그램 저장소에 보관됩니다."
      ],
    "在「翻译服务」中展开 Google Gemini，填写并保存从 Google AI Studio 获取的 API Key。可使用「检查连接」核对模型访问权限，或用「测试生成」验证响应。":
      [
        "In Translation services, expand Google Gemini and save an API key from Google AI Studio. Use Check connection to verify model access or Test generation to verify a response.",
        "「翻訳サービス」で Google Gemini を展開し、Google AI Studio で取得した API キーを保存します。「接続を確認」でモデルへのアクセスを、「生成をテスト」で応答を確認できます。",
        "‘번역 서비스’에서 Google Gemini를 펼쳐 Google AI Studio에서 받은 API 키를 저장하세요. ‘연결 확인’으로 모델 접근 권한을, ‘생성 테스트’로 응답을 확인할 수 있습니다."
      ],
    "Chrome 本地翻译在设备端离线运行，不消耗云端 API 额度。请在「翻译服务 → Chrome 本地翻译」中打开「管理语言包」，并按需准备语言包。":
      [
        "Chrome on-device translation runs offline on your device without using cloud API quota. Open Manage language packs in Translation services under Chrome on-device to prepare the packs you need.",
        "Chrome ローカル翻訳はデバイス上でオフラインで動作し、クラウド API の使用枠を消費しません。「翻訳サービス」の「Chrome ローカル翻訳」から「言語パックを管理」を開き、必要なパックを用意します。",
        "Chrome 로컬 번역은 기기에서 오프라인으로 작동하며 클라우드 API 할당량을 사용하지 않습니다. ‘번역 서비스 → Chrome 로컬 번역’에서 ‘언어 팩 관리’를 열어 필요한 언어 팩을 준비하세요."
      ],
    翻译服务商: ["Translation providers", "翻訳サービス", "번역 서비스 제공업체"],
    模型分配: ["Model assignment", "モデルの割り当て", "모델 할당"],
    分类控制与清理策略: [
      "Cache categories & eviction",
      "キャッシュの分類と削除方式",
      "캐시 분류 및 정리 정책"
    ],
    "未单独指定模型的翻译功能均使用全局翻译模型。": [
      "Translation features without a separate model use the global translation model.",
      "個別にモデルを指定していない翻訳機能は、グローバル翻訳モデルを使用します。",
      "별도 모델이 지정되지 않은 번역 기능은 전역 번역 모델을 사용합니다."
    ],
    设置模式: ["Settings mode", "設定モード", "설정 모드"],
    闲置时自动淡化: [
      "Auto-dim when idle",
      "待機時に自動で薄くする",
      "유휴 시 자동으로 흐리게"
    ],
    "闲置 8 秒后降低不透明度。": [
      "Reduces opacity after 8 seconds of inactivity.",
      "8秒間操作がないと不透明度を下げます。",
      "8초 동안 유휴 상태이면 불투명도를 낮춥니다."
    ],
    翻译服务: ["Translation services", "翻訳サービス", "번역 서비스"],
    内容翻译: ["Content translation", "コンテンツ翻訳", "콘텐츠 번역"],
    标题与简介: ["Titles & description", "タイトルと概要", "제목 및 설명"],
    翻译标题: ["Translate titles", "タイトルを翻訳", "제목 번역"],
    翻译简介: ["Translate description", "概要を翻訳", "설명 번역"],
    译文显示方式: ["Display mode", "表示方法", "표시 방식"],
    覆盖原文: ["Replace original", "原文を置換", "원문 대체"],
    下方显示: ["Show below", "下に表示", "아래에 표시"],
    每次翻译标题上限: [
      "Max titles per batch",
      "1回のタイトル翻訳上限",
      "회당 최대 제목 번역 수"
    ],
    评论翻译: ["Comments", "コメント翻訳", "댓글 번역"],
    目标语言: ["Target language", "対象言語", "대상 언어"],
    每次翻译数量上限: ["Max items per batch", "1回の翻訳上限", "회당 최대 번역 수"],
    发送翻译: ["Draft translation", "送信前の翻訳", "작성 번역"],
    评论发送前翻译: [
      "Translate comment drafts",
      "コメント送信前翻訳",
      "댓글 작성 번역"
    ],
    直播聊天发送前翻译: [
      "Translate live chat drafts",
      "ライブチャット送信前翻訳",
      "실시간 채팅 작성 번역"
    ],
    默认目标语言: ["Default target language", "既定の対象言語", "기본 대상 언어"],
    自定义翻译指令: [
      "Custom translation instructions",
      "カスタム翻訳指示",
      "사용자 지정 번역 지침"
    ],
    "当前使用 Chrome 本地翻译，不支持自定义指令。": [
      "Chrome local translation is active and does not support custom instructions.",
      "Chrome のローカル翻訳を使用中です。カスタム指示には対応していません。",
      "현재 Chrome 로컬 번역을 사용 중이며 사용자 지정 지침을 지원하지 않습니다."
    ],
    "指导 AI 按照指定的语气、风格和表达习惯进行翻译。": [
      "Guide the AI to translate with your preferred tone, style, and phrasing.",
      "指定した口調・スタイル・表現で翻訳するよう AI に指示します。",
      "지정한 어조, 스타일 및 표현 습관에 따라 번역하도록 AI에 지시합니다."
    ],
    "例如：使用自然、口语化的表达，保持原文语气，避免生硬的直译。翻译成韩语时使用适当的敬语。": [
      "Example: Use natural, conversational phrasing, keep the original tone, and avoid stiff literal translation. Use polite speech when translating into Korean.",
      "例：自然で口語的な表現を使い、元の口調を保ち、直訳を避けてください。韓国語に翻訳する際は適切な敬語を使ってください。",
      "예: 자연스럽고 구어적인 표현을 사용하고 원문의 어조를 유지하며 딱딱한 직역을 피하세요. 한국어로 번역할 때는 적절한 존댓말을 사용하세요."
    ],
    "输入本次翻译指令...": [
      "Enter instructions for this translation...",
      "今回の翻訳指示を入力...",
      "이번 번역 지침 입력..."
    ],
    接收目标语言: ["Target language", "受信対象言語", "수신 대상 언어"],
    默认开启聊天翻译: [
      "Enable chat translation by default",
      "チャット翻訳を既定でオン",
      "기본적으로 채팅 번역 켜기"
    ],
    恢复开启: ["Re-enable", "有効に戻す", "다시 켜기"],
    系统: ["System", "システム", "시스템"],
    圆体: ["Rounded", "丸ゴシック", "둥근체"],
    文楷: ["WenKai", "文楷", "문해"],
    展开: ["Show", "表示", "펼치기"],
    官方字体: ["Official fonts", "公式フォント", "공식 글꼴"],
    导入字体: ["Import font", "フォントを読み込む", "글꼴 가져오기"],
    导入进度: ["Import progress", "読み込みの進行状況", "가져오기 진행률"],
    自定义字体: ["Custom fonts", "カスタムフォント", "사용자 글꼴"],
    "＋ 导入": ["＋ Import", "＋ インポート", "＋ 가져오기"],
    请选择有权使用的本地字体: [
      "Choose a local font you have permission to use",
      "使用権のあるローカルフォントを選択してください",
      "사용 권한이 있는 로컬 글꼴을 선택하세요"
    ],
    下载进度: ["Download progress", "ダウンロードの進捗", "다운로드 진행률"],
    下载尚未接通: ["Download unavailable", "ダウンロード未対応", "다운로드 미지원"],
    字体名称: ["Font name", "フォント名", "글꼴 이름"],
    重命名: ["Rename", "名前を変更", "이름 바꾸기"],
    "字体文件必须小于或等于 64 MiB": [
      "Font files must be 64 MiB or smaller",
      "フォントは64 MiB以下にしてください",
      "글꼴 파일은 64 MiB 이하여야 합니다"
    ],
    字体格式不受支持或文件损坏: [
      "Unsupported or damaged font",
      "非対応または破損したフォント",
      "지원하지 않거나 손상된 글꼴"
    ],
    "请输入有效名称（最多 80 个字符）": [
      "Enter a valid name (up to 80 characters)",
      "有効な名前を入力してください（80文字まで）",
      "유효한 이름을 입력하세요(최대 80자)"
    ],
    此字体名称已使用: [
      "This font name is already in use",
      "このフォント名は使用済みです",
      "이미 사용 중인 글꼴 이름입니다"
    ],
    下载文件未通过完整性检查: [
      "The downloaded file failed verification",
      "ダウンロードしたファイルを検証できませんでした",
      "다운로드 파일이 무결성 확인에 실패했습니다"
    ],
    未获得下载权限: [
      "Download permission was denied",
      "ダウンロードの権限がありません",
      "다운로드 권한이 거부되었습니다"
    ],
    "下载失败，请重试": [
      "Download failed. Try again.",
      "ダウンロードに失敗しました。再試行してください",
      "다운로드에 실패했습니다. 다시 시도하세요"
    ],
    "字体存储已达到 512 MiB": [
      "The 512 MiB font storage limit has been reached",
      "フォントの保存容量が512 MiBに達しました",
      "글꼴 저장 한도인 512 MiB에 도달했습니다"
    ],
    本机存储空间不足: [
      "Not enough local storage",
      "ローカルの空き容量が不足しています",
      "로컬 저장 공간이 부족합니다"
    ],
    "字体操作失败，请重试": [
      "Font operation failed. Try again.",
      "フォントの操作に失敗しました。再試行してください",
      "글꼴 작업에 실패했습니다. 다시 시도하세요"
    ],
    此字体已安装: [
      "This font is already installed",
      "このフォントはインストール済みです",
      "이미 설치된 글꼴입니다"
    ],
    下载: ["Download", "ダウンロード", "다운로드"],
    移除: ["Remove", "削除", "제거"],
    预留: ["Planned", "予定", "예정"],
    查看说明: ["View description", "説明を表示", "설명 보기"],
    已启用: ["Enabled", "有効", "사용 중"],
    已关闭: ["Disabled", "無効", "사용 안 함"]
  };
  // 单向新旧键兼容映射：旧中文展示文案 -> 稳定语义 Key（零循环、译文唯一真源在 strings）。
  var legacyAliases = {
    翻译: "common.action.translate",
    取消: "common.action.cancel",
    保存: "common.action.save",
    界面语言: "settings.general.interfaceLanguage",
    界面主题: "settings.general.interfaceTheme",
    字幕外观: "settings.subtitle.appearance",
    管理字体: "settings.subtitle.manageFonts",
    清除缓存: "settings.cache.clear",
    恢复默认设置: "settings.reset.action",
    字幕翻译设置: "panel.subtitle.settingsLabel",
    "仅提前翻译当前播放位置后 90 秒": "panel.subtitle.tokenSavingHint",
    "请输入 API Key": "settings.apiKey.placeholder",
    "已翻译 {0} / {1}": "panel.status.translatedProgress"
  };
  var SEMANTIC_KEY_PATTERN = /^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/;
  var EXPLICIT_ATTRIBUTES = [
    ["data-i18n-title", "title"],
    ["data-i18n-aria-label", "aria-label"],
    ["data-i18n-placeholder", "placeholder"]
  ];
  var NON_TEXT_BIND_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "SCRIPT", "STYLE"]);
  var bindings = [];
  var boundElements = new WeakSet();
  var boundTextNodes = new WeakSet();
  var boundElementAttrs = new WeakMap();
  var listeners = new Set();
  var language = YTT.Constants.DEFAULT_UI_LANGUAGE;

  function resolveKey(source) {
    if (typeof source !== "string" || !source) {
      return "";
    }
    if (Object.hasOwn(strings, source)) {
      return source;
    }
    if (Object.hasOwn(legacyAliases, source)) {
      var target = legacyAliases[source];
      if (Object.hasOwn(strings, target)) {
        return target;
      }
    }
    return source;
  }

  function hasKey(source) {
    return Object.hasOwn(strings, resolveKey(source));
  }

  function isSemanticKey(source) {
    return typeof source === "string" && SEMANTIC_KEY_PATTERN.test(source);
  }

  function text(source, ...values) {
    return textFor(language, source, ...values);
  }

  function textFor(locale, source, ...values) {
    var key = resolveKey(source);
    var entry = Object.hasOwn(strings, key) ? strings[key] : null;
    var message;
    if (entry) {
      var index = translatedLanguages.indexOf(locale);
      message =
        entry[index] ||
        (locale === "zh-CN" && !isSemanticKey(key) ? key : entry[0]) ||
        "";
    } else {
      message = isSemanticKey(source) ? "" : String(source ?? "");
    }
    return message.replace(/\{(\d+)\}/g, function (token, index) {
      return values[index] ?? token;
    });
  }

  function normalizeStaticLabel(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function hasBoundAttribute(element, attribute) {
    var set = boundElementAttrs.get(element);
    return Boolean(set && set.has(attribute));
  }

  function markBoundAttribute(element, attribute) {
    var set = boundElementAttrs.get(element);
    if (!set) {
      set = new Set();
      boundElementAttrs.set(element, set);
    }
    set.add(attribute);
  }

  function findDirectTextNode(element) {
    var children = element.childNodes;
    if (!children || !children.length) {
      return null;
    }
    var firstText = null;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child && child.nodeType === 3) {
        if (!firstText) {
          firstText = child;
        }
        if (normalizeStaticLabel(child.data)) {
          return child;
        }
      }
    }
    return firstText;
  }

  function queryElements(root, selector) {
    var list = [];
    if (typeof root.matches === "function" && root.matches(selector)) {
      list.push(root);
    }
    if (typeof root.querySelectorAll === "function") {
      root.querySelectorAll(selector).forEach(function (element) {
        list.push(element);
      });
    }
    return list;
  }

  // Keep the original Chinese labels as the fallback for both documents.
  function bind(root) {
    if (!root) {
      return;
    }
    // 1. 显式文本绑定优先于旧文本 TreeWalker 扫描，避免同一节点重复绑定。
    queryElements(root, "[data-i18n]").forEach(function (element) {
      if (
        boundElements.has(element) ||
        NON_TEXT_BIND_TAGS.has(String(element.tagName || "").toUpperCase())
      ) {
        return;
      }
      var key = normalizeStaticLabel(element.getAttribute("data-i18n"));
      if (!key) {
        return;
      }
      var textNode = findDirectTextNode(element);
      if (textNode) {
        boundElements.add(element);
        boundTextNodes.add(textNode);
        bindings.push({ node: textNode, source: key, fallback: textNode.data });
      } else if (!element.children || element.children.length === 0) {
        boundElements.add(element);
        bindings.push({
          node: element,
          textContent: true,
          source: key,
          fallback: element.textContent || ""
        });
      }
    });
    // 2. 显式属性绑定（title / aria-label / placeholder）。
    EXPLICIT_ATTRIBUTES.forEach(function (pair) {
      var dataAttr = pair[0];
      var targetAttr = pair[1];
      queryElements(root, "[" + dataAttr + "]").forEach(function (element) {
        if (hasBoundAttribute(element, targetAttr)) {
          return;
        }
        var key = normalizeStaticLabel(element.getAttribute(dataAttr));
        if (!key) {
          return;
        }
        markBoundAttribute(element, targetAttr);
        bindings.push({
          node: element,
          attribute: targetAttr,
          source: key,
          fallback: element.getAttribute(targetAttr) || ""
        });
      });
    });
    // 3. 兼容未迁移静态文本与属性节点（保留空白规范化）。
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      if (
        boundTextNodes.has(node) ||
        (node.parentElement && boundElements.has(node.parentElement))
      ) {
        continue;
      }
      var label = normalizeStaticLabel(node.data);
      if (hasKey(label)) {
        boundTextNodes.add(node);
        bindings.push({ node: node, source: label, fallback: node.data });
      }
    }
    queryElements(root, "[aria-label], [title], [placeholder]").forEach(function (element) {
      ["aria-label", "title", "placeholder"].forEach(function (attribute) {
        if (hasBoundAttribute(element, attribute)) {
          return;
        }
        var label = normalizeStaticLabel(element.getAttribute(attribute));
        if (hasKey(label)) {
          markBoundAttribute(element, attribute);
          bindings.push({
            node: element,
            attribute: attribute,
            source: label,
            fallback: element.getAttribute(attribute) || ""
          });
        }
      });
    });
  }

  function apply(value) {
    language = Object.hasOwn(languages, value) ? value : YTT.Constants.DEFAULT_UI_LANGUAGE;
    document.documentElement.lang = language;
    bindings.forEach(function (binding) {
      var label = hasKey(binding.source) ? text(binding.source) : binding.fallback;
      if (binding.attribute) {
        binding.node.setAttribute(binding.attribute, label);
      } else if (binding.textContent) {
        binding.node.textContent = label;
      } else {
        binding.node.data = label;
      }
    });
    listeners.forEach(function (listener) {
      listener(language);
    });
  }

  YTT.UILanguage = Object.freeze({
    languages: languages,
    text: text,
    textFor: textFor,
    bind: bind,
    initialize: async function () {
      bind(document.head);
      bind(document.body);
      var revision = 0;
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area === "local" && changes.uiLanguage) {
          revision++;
          apply(changes.uiLanguage.newValue);
        }
      });
      var stored = await chrome.storage.local.get("uiLanguage");
      if (!revision) {
        apply(stored.uiLanguage);
      }
    },
    onChange: function (listener) {
      listeners.add(listener);
      return function () {
        listeners.delete(listener);
      };
    }
  });
})();
