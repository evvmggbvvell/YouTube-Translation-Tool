(function () {
  "use strict";
  globalThis.YTT_TEST_FIXTURES = Object.freeze({
    json3Auto: JSON.stringify({
      events: [
        {
          tStartMs: "1000",
          dDurationMs: "1200",
          segs: [{ utf8: "Hello " }, { utf8: "world 👋" }]
        },
        {
          tStartMs: 2200,
          segs: [{ utf8: "안녕하세요" }]
        },
        { tStartMs: 4000 }
      ]
    }),
    json3Manual: JSON.stringify({
      events: [
        {
          tStartMs: 0,
          dDurationMs: 1000,
          segs: [{ utf8: "Same" }]
        },
        {
          tStartMs: 3000,
          dDurationMs: 1000,
          segs: [{ utf8: "Same" }]
        }
      ]
    }),
    srv3: '<timedtext><head><pen id="1"/></head><body><p t="1000" d="2000"><s>Subtitle</s><br/><s>line ♪</s></p></body></timedtext>',
    legacy:
      '<transcript><text start="1.25" dur="2.5">English &amp; 日本語</text><text start="4.0">Last</text></transcript>',
    ttml: '<tt xmlns="http://www.w3.org/ns/ttml"><body><div><p begin="00:00:01.000" end="00:00:03.000"><span>첫 줄</span><br/><span>二行目</span></p><p begin="3.5s" dur="1500ms">Done</p></div></body></tt>',
    webvtt:
      "WEBVTT\n\nNOTE ignored\nnot a cue\n\nSTYLE\n::cue { color: lime; }\n\nREGION\nid:r1\n\ncue-id\n00:00:01.000 --> 00:00:04.000 position:50%\n<b>Line 1</b>\nLine 2 &amp; 😀\n",
    overlap:
      '<transcript><text start="1" dur="4">Speaker A</text><text start="2" dur="2">Speaker B</text></transcript>',
    autoIncrement: JSON.stringify({
      events: [
        {
          tStartMs: 0,
          dDurationMs: 1000,
          segs: [{ utf8: "hello" }]
        },
        {
          tStartMs: 900,
          dDurationMs: 1200,
          segs: [{ utf8: "hello world" }]
        },
        {
          tStartMs: 2050,
          dDurationMs: 900,
          segs: [{ utf8: "hello world" }]
        }
      ]
    }),
    transcriptJson: JSON.stringify({
      actions: [
        {
          updateEngagementPanelAction: {
            content: {
              transcriptRenderer: {
                content: {
                  transcriptSearchPanelRenderer: {
                    body: {
                      transcriptSegmentListRenderer: {
                        initialSegments: [
                          {
                            transcriptSegmentRenderer: {
                              startMs: "1500",
                              endMs: "3000",
                              snippet: { runs: [{ text: "こんにちは" }, { text: "！" }] }
                            }
                          },
                          {
                            transcriptCueRenderer: {
                              startTimeSeconds: 4,
                              text: { simpleText: "English" }
                            }
                          }
                        ]
                      }
                    }
                  }
                }
              }
            }
          }
        }
      ]
    }),
    invalidXml: '<timedtext><body><p t="1">broken',
    invalid: "definitely not captions"
  });
})();
