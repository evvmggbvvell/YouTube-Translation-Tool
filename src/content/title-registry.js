(function () {
  "use strict";

  class TitleRegistry {
    #records = [];

    replace(records) {
      this.#records = records.slice();
    }

    clear() {
      this.#records = [];
    }

    // 调用方可在使用记录前重新校验路由、卡片归属、视频 ID 和原文。
    current() {
      return this.#records.filter((record) => YTT.TitleDetector.isCurrent(record));
    }
  }

  YTT.TitleRegistry = TitleRegistry;
})();
