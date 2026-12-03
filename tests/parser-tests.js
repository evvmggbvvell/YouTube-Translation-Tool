(function () {
  "use strict";
  var F = globalThis.YTT_TEST_FIXTURES,
    output = document.getElementById("results"),
    summary = document.getElementById("summary"),
    passed = 0,
    failed = 0;
  function meta(extra) {
    return Object.assign(
      {
        videoId: "testVideo",
        languageCode: "en",
        name: "Test",
        kind: "",
        trackFingerprint: "test-track"
      },
      extra || {}
    );
  }
  function test(name, run) {
    var row = document.createElement("li");
    try {
      run();
      passed++;
      row.className = "pass";
      row.textContent = "通过  " + name;
    } catch (error) {
      failed++;
      row.className = "fail";
      row.textContent = "失败  " + name + " — " + ((error && error.message) || error);
    }
    output.appendChild(row);
  }
  function assert(value, message) {
    if (!value) {
      throw new Error(message || "断言失败");
    }
  }
  function parse(body, extra) {
    return YTT.SubtitleParser.parseCaptionBody(body, meta(extra));
  }
  test("JSON3 自动生成字幕、字符串时间和空控制事件", function () {
    var result = parse(F.json3Auto, { kind: "asr" });
    assert(result.format === "json3" && result.captionData.cues.length === 2);
  });
  test("JSON3 人工字幕不会全局删除重复台词", function () {
    assert(parse(F.json3Manual).captionData.cues.length === 2);
  });
  test("srv3 XML 与多个 s 节点", function () {
    var value = parse(F.srv3);
    assert(value.format === "srv3" && value.captionData.cues[0].text === "Subtitle\nline ♪");
  });
  test("legacy XML 秒制时间", function () {
    var cues = parse(F.legacy).captionData.cues;
    assert(cues.length === 2 && cues[0].startMs === 1250 && cues[1].durationMs === 3000);
  });
  test("TTML 命名空间、begin/end/dur", function () {
    var cues = parse(F.ttml).captionData.cues;
    assert(cues.length === 2 && cues[0].durationMs === 2000 && cues[1].durationMs === 1500);
  });
  test("WebVTT Cue ID、设置、多行与实体", function () {
    var cue = parse(F.webvtt).captionData.cues[0];
    assert(cue.text === "Line 1\nLine 2 & 😀");
  });
  test("韩文保留", function () {
    assert(parse(F.json3Auto, { kind: "asr" }).captionData.cues[1].text === "안녕하세요");
  });
  test("日文保留", function () {
    assert(parse(F.legacy).captionData.cues[0].text.indexOf("日本語") >= 0);
  });
  test("英文保留", function () {
    assert(parse(F.legacy).captionData.cues[1].text === "Last");
  });
  test("Emoji 保留", function () {
    assert(parse(F.json3Auto, { kind: "asr" }).captionData.cues[0].text.indexOf("👋") >= 0);
  });
  test("音乐符号保留", function () {
    assert(parse(F.srv3).captionData.cues[0].text.indexOf("♪") >= 0);
  });
  test("多行字幕保留", function () {
    assert(parse(F.ttml).captionData.cues[0].text.indexOf("\n") >= 0);
  });
  test("缺失 duration 使用下一 Cue 或默认值", function () {
    var cues = parse(F.legacy).captionData.cues;
    assert(cues[1].durationMs === 3000);
  });
  test("重叠 Cue 不合并", function () {
    var cues = parse(F.overlap).captionData.cues;
    assert(cues.length === 2 && cues[0].endMs > cues[1].startMs);
  });
  test("空 JSON3 控制事件被忽略", function () {
    assert(parse(F.json3Auto, { kind: "asr" }).captionData.cues.length === 2);
  });
  test("自动字幕重复增量保守去重", function () {
    var cues = parse(F.autoIncrement, { kind: "asr" }).captionData.cues;
    assert(cues.length >= 1 && cues[0].text === "hello world");
  });
  test("相同文字在不同时间重复保留", function () {
    assert(parse(F.json3Manual).captionData.cues.length === 2);
  });
  test("嵌套 transcript JSON", function () {
    var value = parse(F.transcriptJson);
    assert(value.format === "transcript-json" && value.captionData.cues.length === 2);
  });
  test("无效字幕格式返回精确错误", function () {
    var code = "";
    try {
      parse(F.invalid);
    } catch (error) {
      code = error.code;
    }
    assert(code === YTT.Messages.CAPTION_FORMAT_UNSUPPORTED);
  });
  test("XML parsererror 返回精确错误", function () {
    var code = "";
    try {
      parse(F.invalidXml);
    } catch (error) {
      code = error.code;
    }
    assert(code === YTT.Messages.SRV3_PARSE_FAILED);
  });
  test("VTT NOTE、STYLE、REGION 不成为字幕", function () {
    assert(parse(F.webvtt).captionData.cues.length === 1);
  });
  summary.textContent = "完成：" + passed + " 项通过，" + failed + " 项失败";
  summary.className = failed ? "fail" : "pass";
})();
