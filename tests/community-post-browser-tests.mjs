import assert from "node:assert/strict";

const post = (id, text, long = false) =>
  `<ytd-backstage-post-renderer data-fixture="${id}" style="display:block; min-height:95px; max-width:600px">
    <ytd-expander id="contentTextExpander" ${long ? "collapsed" : ""} style="display:block">
      <style>
        ytd-expander[collapsed] > #content { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      </style>
      <div id="content">
        <yt-formatted-string id="content-text" style="display:block; font:500 15px/22px Georgia; color:rgb(12, 43, 67); letter-spacing:.3px; white-space:pre-wrap; overflow-wrap:anywhere">${text}</yt-formatted-string>
      </div>
      ${long ? '<button id="less" hidden>Show less</button><button id="more">了解详情</button>' : ""}
    </ytd-expander>
    ${long ? '<figure id="post-attachment"><img alt="Fixture attachment"><video></video></figure>' : ""}
  </ytd-backstage-post-renderer>`;
const body =
  'Long body <a href="/hashtag/music" style="color:rgb(6, 95, 212); text-decoration:none">#music</a> 😀 <img src="data:," alt="🎵">.<br>Middle line<br>Last line <a href="https://example.com/story" target="_blank" style="color:rgb(8, 70, 143); text-decoration:none">https://example.com/story</a> #끝 <span id="ellipsis" aria-hidden="true">...</span><span style="display:none">Hidden fixture text</span>';
const editor = (
  id,
  renderer = "ytd-comment-dialog-renderer"
) => `<${renderer} id="${id}" style="display:block">
  <ytd-commentbox id="commentbox" modern style="display:block">
    <div id="main">
      <div id="creation-box" style="border-bottom:1px solid #ccc;padding-bottom:6px">
        <ytd-emoji-input><yt-formatted-string id="contenteditable-textarea">
          <div id="contenteditable-root" contenteditable="true" style="min-height:30px;white-space:pre-wrap"></div>
        </yt-formatted-string></ytd-emoji-input>
      </div>
      <div id="footer" style="display:flex;align-items:center;justify-content:space-between;margin-top:8px">
        <div id="emoji" style="flex:1;display:flex;align-items:center">
          <button id="emoji-button" type="button">😊</button>
        </div>
        <div id="buttons" style="display:flex;align-items:center;gap:8px">
          <button id="cancel-button" type="button">Cancel</button>
          <button class="native-submit" id="submit-button" type="button">Comment</button>
        </div>
      </div>
    </div>
  </ytd-commentbox>
</${renderer}>`;
const comments = `<ytd-comments style="display:block">
  <ytd-comments-header-renderer style="display:block">
    <ytd-comment-simplebox-renderer id="main-composer" style="display:block">
      <button id="open-comment">Add comment</button>${editor("main-editor").replace('id="main-editor"', 'id="main-editor" hidden')}
    </ytd-comment-simplebox-renderer>
  </ytd-comments-header-renderer>
  <ytd-comment-thread-renderer style="display:block">
    <ytd-comment-view-model style="display:block" comment-id="main-id">
      <ytd-expander style="display:block"><div id="content"><div id="content-text">Main comment</div></div>
      <button id="more" onclick="this.hidden=true;this.nextElementSibling.hidden=false">Read more</button><button id="less" hidden>Read less</button></ytd-expander>
      <ytd-comment-engagement-bar style="display:block" id="engagement"><button id="open-reply">Reply</button></ytd-comment-engagement-bar>
    </ytd-comment-view-model>
    <ytd-comment-replies-renderer style="display:block" id="replies">
      <ytd-comment-renderer style="display:block" comment-id="reply-id"><div id="content-text">Reply comment</div></ytd-comment-renderer>
    </ytd-comment-replies-renderer>
  </ytd-comment-thread-renderer>
</ytd-comments>`;
const listing = Array.from({ length: 23 }, (_, index) => post(index, "Post body " + index)).join(
  ""
);

const channelHomePostCard = (id, text, { clamped = false, decoy = false, linked = false } = {}) => {
  const clampStyle = clamped
    ? "display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; line-height:20px; max-height:40px;"
    : "display:block; line-height:20px;";
  const bodyHtml = `${decoy ? '<yt-formatted-string id="content-text" style="display:none">Hidden decoy text</yt-formatted-string>' : ""}
    <yt-formatted-string id="home-content-text" style="font:400 14px/20px Roboto, sans-serif; color:rgb(15, 15, 15); ${clampStyle}">${text}</yt-formatted-string>`;
  return `<ytd-post-renderer data-home-post="${id}" style="display:flex; flex-direction:column; flex:none; width:320px; border:1px solid #ddd; padding:12px; box-sizing:border-box">
    <div id="body" style="display:flex; gap:12px">
      <div id="post-text" style="flex:1; min-width:0">
        ${linked ? `<a class="card-post-link" href="/post/UgChannelShared" style="text-decoration:none; color:inherit">${bodyHtml}</a>` : bodyHtml}
      </div>
      <div id="content-attachment" style="flex:none; width:72px; height:72px"><img alt="Card photo" src="data:,"></div>
    </div>
    <div id="toolbar" style="display:flex; gap:8px; margin-top:8px">
      <button type="button" class="fixture-like">Like</button>
      <button type="button" class="fixture-comment">Comment</button>
      <button type="button" class="fixture-share">Share</button>
    </div>
  </ytd-post-renderer>`;
};

const channelHomeSharedText =
  'Channel home shared post <a href="/hashtag/music">#music</a> 🎵';
const channelHomeClampedText =
  "First line of a very long channel home post card that keeps wrapping across multiple lines so CSS line clamp clips it cleanly in the horizontal shelf. ".repeat(
    3
  );
const channelHomeTruncatedText = "Truncated home preview text...";
const channelHomeOffscreenText = "Offscreen horizontal card post";

const channelHomeMarkup = `<ytd-browse page-subtype="channels">
  <video id="channel-trailer"></video>
  <ytd-shelf-renderer id="channel-posts-shelf">
    <yt-horizontal-list-renderer id="channel-posts-carousel" style="display:flex; width:720px; overflow:hidden; gap:12px">
      ${channelHomePostCard("shared", channelHomeSharedText, { decoy: true })}
      ${channelHomePostCard("clamped", channelHomeClampedText, { clamped: true, linked: true })}
      ${channelHomePostCard("truncated", channelHomeTruncatedText)}
      ${channelHomePostCard("offscreen", channelHomeOffscreenText)}
    </yt-horizontal-list-renderer>
  </ytd-shelf-renderer>
</ytd-browse>`;

export const postPages = {
  "/@fixture/posts": `<ytd-browse page-subtype="channels">${listing}</ytd-browse>`,
  "/post/UgFixture": `<ytd-backstage-post-thread-renderer style="display:block">
    ${post("detail", body, true)}
  </ytd-backstage-post-thread-renderer>${comments}`,
  "/post/UgOther": `<ytd-backstage-post-thread-renderer style="display:block">
    ${post("other", "Other post")}
  </ytd-backstage-post-thread-renderer>${comments}`,
  "/@channelposts": channelHomeMarkup,
  "/@channelposts/featured": channelHomeMarkup,
  "/@channelposts/posts": `<ytd-browse page-subtype="channels">
    ${post("tab-shared", channelHomeSharedText)}
    ${post("tab-full", "Truncated home preview text")}
  </ytd-browse>`,
  "/@channelposts/videos": `<ytd-browse page-subtype="channels">
    <video id="channel-videos-preview"></video>
    ${channelHomePostCard("disallowed", "Should never translate on videos tab")}
  </ytd-browse>`,
  "/post/UgChannelShared": `<ytd-backstage-post-thread-renderer style="display:block">
    ${post("detail-shared", channelHomeSharedText)}
  </ytd-backstage-post-thread-renderer>`
};

export async function testCommunityDraftActions({ read, readWorker, mouseClick, until }) {
  const activateMain = () =>
    read(`(() => {
      const editor = document.querySelector("#main-editor");
      editor.hidden = false;
      editor.querySelector("[contenteditable]").focus();
      return true;
    })()`);
  await activateMain();
  await until(() =>
    read('document.querySelectorAll(".ytt-comment-inline-translate").length === 1')
  );
  assert.equal(await read('document.querySelectorAll(".ytt-comment-composer").length'), 0);
  await read(
    `document.querySelector("#engagement").insertAdjacentHTML("beforeend", ${JSON.stringify(editor("reply-editor", "ytd-comment-reply-dialog-renderer"))}); true`
  );
  await read(`window.fixtureSends = 0;
    document.querySelectorAll(".native-submit").forEach(node => {
      node.addEventListener("click", () => fixtureSends++);
    }); true`);
  await until(() =>
    read('document.querySelectorAll(".ytt-comment-inline-translate").length === 2')
  );
  for (const [editorId, original] of [
    ["main-editor", "Main draft"],
    ["reply-editor", "Reply draft"]
  ]) {
    const scope = `document.querySelector("#${editorId}")`;
    await until(() => read(`!${scope}.querySelector(".ytt-comment-inline-lang").disabled`));
    assert.equal(await read(`${scope}.querySelector(".ytt-comment-inline-lang").value`), "fr");
    const point = await read(`(() => {
      const box = ${scope};
      const input = box.querySelector("[contenteditable]");
      input.textContent = ${JSON.stringify(original)};
      input.dispatchEvent(new Event("input", {bubbles: true}));
      const button = box.querySelector(".ytt-comment-inline-translate");
      button.scrollIntoView({block:"center"});
      const r = button.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    })()`);
    await mouseClick(...point);
    await until(() =>
      read(
        `${scope}.querySelector(".ytt-comment-inline-text").textContent === ${JSON.stringify("译文 " + original)}`
      )
    );
    assert.equal(
      await read(`document.querySelector("#${editorId} [contenteditable]").textContent`),
      original
    );
    const action = `${scope}.querySelector(".ytt-comment-inline-translate")`;
    const clickAction = async () => {
      const [x, y] = await read(`(() => {
        const button = ${action};
        button.scrollIntoView({block: "center"});
        const r = button.getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      })()`);
      await mouseClick(x, y);
    };
    await until(() => read(`${action}.textContent === "填入" && !${action}.disabled`));
    await clickAction();
    assert.equal(await read(`${action}.textContent`), "恢复");
    assert.equal(
      await read(`${scope}.querySelector("[contenteditable]").textContent`),
      "译文 " + original
    );
    await clickAction();
    assert.equal(await read(`${action}.textContent`), "填入");
    assert.equal(await read(`${scope}.querySelector("[contenteditable]").textContent`), original);
    const request = await readWorker("communityDraftRequests.at(-1)");
    assert.equal(request.model, "deepseek-flash");
    assert.equal(request.text, original);
    assert.match(request.prompt, /评论.*Français.*可直接发布/);
  }
  assert.equal(await read("fixtureSends"), 0);
  assert.equal(await readWorker("communityDraftRequests.length"), 2);
  await read('document.querySelector("#reply-editor").remove(); true');
  await until(() =>
    read('document.querySelectorAll(".ytt-comment-inline-translate").length === 1')
  );
  console.log("Community comment and reply draft actions passed");
}

export async function testCommunityPosts({
  browse,
  read,
  readWorker,
  readSettings,
  send,
  clickFloating,
  waitForFeedback,
  mouseClick,
  moveMouse,
  until,
  reload
}) {
  await until(() => readSettings('!document.querySelector("#postBatchSize").disabled'));
  assert.deepEqual(
    await readSettings(
      `Array.from(document.querySelector("#postBatchSize").options, o => o.value)`
    ),
    ["10", "20", "50", "100"]
  );
  assert.equal(await readSettings('document.querySelector("#postBatchSize").value'), "20");
  assert.equal(
    await readSettings('document.querySelector(".settings-left > :last-child h2").id'),
    "postsHeading"
  );
  const setting = (id, value) =>
    readSettings(`(() => {
    const control = document.getElementById(${JSON.stringify(id)});
    if (control.matches("fieldset")) {
      control.querySelector('input[value="' + ${JSON.stringify(value)} + '"]').click();
      return true;
    }
    control.value = ${JSON.stringify(value)};
    control.dispatchEvent(new Event("change"));
    return true;
  })()`);
  const toggleFor = (id) =>
    `document.querySelector('[data-fixture="${id}"] .ytt-post-translation > button')`;
  const toggleStyle = (toggle) =>
    read(`(() => {
      const style = getComputedStyle(${toggle});
      return [style.color, style.textDecorationLine];
    })()`);
  await setting("postBatchSize", "10");
  await readWorker(`globalThis.communityFetches = [];
    globalThis.communityDraftRequests = [];
    globalThis.retryReply = true;
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      const text = JSON.parse(body.messages[1].content);
      communityFetches.push(text);
      if (text.comment?.endsWith(" draft")) {
        communityDraftRequests.push({ model: body.model, prompt: body.messages[0].content, text: text.comment });
      }
      if (text.comment === "Reply comment" && retryReply) {
        retryReply = false;
        return new Response("", {status: 503});
      }
      return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({
        translation: text.post?.startsWith("Long body")
          ? text.post.replace("Long body", "正文译文").replace("Last line", "末行译文").replace("Expanded paragraph.", "展开后的段落。")
          : "译文 " + (text.post || text.comment)
      })}}]});
    }; true`);
  await until(() => readWorker("getPostSettings().then(s => s.count === 10)"));
  await browse("/@fixture/posts", false);
  await read(
    'document.querySelector(\'[data-fixture="18"]\').scrollIntoView({block:"center"}); true'
  );
  await clickFloating();
  await waitForFeedback("已处理 10 条帖子正文");
  const firstBatch = await readWorker("communityFetches");
  assert.equal(firstBatch.length, 10);
  assert.equal(
    firstBatch.some(({ post }) => post === "Post body 0"),
    false
  );
  assert.equal(
    firstBatch.some(({ post }) => post === "Post body 18"),
    true
  );
  assert.equal(await read('document.querySelectorAll(".ytt-post-translation").length'), 10);
  assert.equal(
    await read(
      'document.querySelectorAll("ytd-expander :is(#more, #less), .ytt-post-translation button:not([hidden])").length'
    ),
    0
  );
  await read(`document.querySelector("ytd-browse").insertAdjacentHTML("beforeend", ${JSON.stringify(post("dynamic", "New continuation post"))});
    const dynamicPost = document.querySelector('[data-fixture="dynamic"]');
    dynamicPost.querySelector("ytd-expander").insertAdjacentHTML("beforeend",
      '<a id="more" href="/post/UgOther">了解详情</a>');
    dynamicPost.scrollIntoView({block:"center"}); true`);
  await clickFloating();
  await waitForFeedback("已处理 10 条帖子正文");
  assert.equal(
    await readWorker('communityFetches.some(({post}) => post === "New continuation post")'),
    true
  );
  assert.equal(
    await read(`(() => {
    const post = document.querySelector('[data-fixture="dynamic"]');
    const link = post.querySelector("#more");
    return link.getAttribute("href") === "/post/UgOther" &&
      getComputedStyle(post.querySelector(".ytt-post-translation > div")).maxBlockSize === "none" &&
      !post.querySelector(".ytt-post-translation button:not([hidden])");
  })()`),
    true
  );
  await reload();
  await until(() => read('document.querySelectorAll(".ytt-post-translation").length === 19'));
  assert.equal(await readWorker("communityFetches.length"), 20);

  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState(null, "", "/post/UgFixture");
    document.querySelector("main").innerHTML = ${JSON.stringify(postPages["/post/UgFixture"])};
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  const postBody = "document.querySelector('[data-fixture=\"detail\"] #content-text')";
  const nativeStyles = [
    "font-family",
    "font-size",
    "font-weight",
    "line-height",
    "letter-spacing",
    "color",
    "white-space",
    "overflow-wrap"
  ];
  const styleOf = (element) =>
    read(`(() => {
    const style = getComputedStyle(${element});
    return ${JSON.stringify(nativeStyles)}.map(property => style.getPropertyValue(property));
  })()`);
  const originalStyle = await styleOf(postBody);
  const translated = 'document.querySelector(".ytt-post-translation > div")';
  await read(`window.fixturePostBody = ${postBody};
    window.fixtureOriginal = fixturePostBody.textContent;
    window.fixtureNative = [
      fixturePostBody.querySelector("a"), fixturePostBody.querySelector("img"),
      fixturePostBody.querySelector("br"), document.querySelector("#contentTextExpander #more"),
      document.querySelector("#post-attachment")
    ]; true`);
  await clickFloating();
  await waitForFeedback("已处理 1 条帖子正文，评论翻译失败");
  assert.equal(await readWorker("communityFetches.length"), 23);
  assert.equal(
    await read(`${translated}.textContent`),
    "正文译文 #music 😀 🎵.\nMiddle line\n末行译文 https://example.com/story #끝"
  );
  assert.deepEqual(
    await read(`Array.from(${translated}.querySelectorAll("a"), link =>
      [link.textContent, link.href, link.target, link.rel])`),
    [
      ["#music", "https://www.youtube.com/hashtag/music", "", ""],
      ["https://example.com/story", "https://example.com/story", "_blank", "noopener"],
      ["#끝", "https://www.youtube.com/hashtag/%EB%81%9D", "", ""]
    ]
  );
  assert.equal(
    await read(`${translated}.querySelector('a[target="_blank"]').checkVisibility()`),
    false
  );
  assert.deepEqual(
    await read(`Array.from(${translated}.querySelectorAll("a"), link => {
      const style = getComputedStyle(link);
      return [style.color, style.textDecorationLine];
    })`),
    [
      ["rgb(6, 95, 212)", "none"],
      ["rgb(8, 70, 143)", "none"],
      ["rgb(6, 95, 212)", "none"]
    ]
  );
  assert.equal(
    await readWorker(
      'communityFetches.find(({post}) => post?.startsWith("Long body")).post.includes("Hidden fixture text")'
    ),
    false
  );
  assert.equal(
    await readWorker(
      'communityFetches.find(({post}) => post?.startsWith("Long body")).post.includes("https://example.com")'
    ),
    false
  );
  assert.equal(
    await read(
      'document.querySelector("#contentTextExpander #less").previousElementSibling.className'
    ),
    "ytt-post-translation"
  );
  assert.deepEqual(await styleOf(translated), originalStyle);
  const clipped = (element) => read(`(${element}).scrollHeight > (${element}).clientHeight`);
  const original = `${postBody}.parentElement`;
  assert.equal(await clipped(original), true);
  const preview = () =>
    read(`getComputedStyle(${translated}).webkitLineClamp === "2" &&
    !${translated}.innerText.includes("末行译文")`);
  assert.equal(await preview(), true);
  assert.equal(await read(`${translated}.clientHeight === ${original}.clientHeight`), true);

  await read('document.querySelector("#replies .ytt-comment-translation button").click(); true');
  await until(() =>
    read(
      'document.querySelector("#replies .ytt-comment-translation-text")?.textContent === "译文 Reply comment"'
    )
  );
  await setting("postDisplayMode", "replace");
  await until(() => read(`${postBody}.textContent.startsWith("正文译文")`));
  const detailToggle = toggleFor("detail");
  await read(`document.documentElement.setAttribute("dark", "");
    ${detailToggle}.parentElement.style.color = "#000"; true`);
  assert.deepEqual(await toggleStyle(detailToggle), ["rgb(170, 170, 170)", "none"]);
  await read('document.documentElement.removeAttribute("dark"); true');
  assert.deepEqual(await toggleStyle(detailToggle), ["rgb(96, 96, 96)", "none"]);
  assert.deepEqual(await styleOf(postBody), originalStyle);
  assert.equal(await read(`${translated}.checkVisibility()`), false);
  assert.equal(
    await read(`(() => {
    const [link, image, line, more, attachment] = fixtureNative;
    return fixturePostBody === ${postBody} &&
      fixturePostBody.firstChild === link.previousSibling &&
      link.getAttribute("href") === "/hashtag/music" &&
      link === fixturePostBody.querySelector("a") &&
      image === fixturePostBody.querySelector("img") &&
      line === fixturePostBody.querySelector("br") &&
      more === document.querySelector("#contentTextExpander #more") &&
      more.getBoundingClientRect().top >= fixturePostBody.parentElement.getBoundingClientRect().bottom &&
      attachment === document.querySelector("#post-attachment") &&
      attachment.querySelector("video").checkVisibility();
  })()`),
    true
  );

  assert.equal(
    await read('!!document.querySelector("ytd-comment-view-model [data-ytt-comment-preview]")'),
    true
  );
  await read('document.querySelector("ytd-comment-view-model #more").click(); true');
  await until(() =>
    read('!document.querySelector("ytd-comment-view-model [data-ytt-comment-preview]")')
  );
  await read(`const toggle = document.querySelector(".ytt-post-translation button");
    for (let i = 0; i < 3; i++) {
      toggle.click();
      if (fixturePostBody.textContent !== fixtureOriginal) { throw Error("Original text drifted"); }
      toggle.click();
      if (!fixturePostBody.textContent.startsWith("正文译文")) { throw Error("Translation drifted"); }
    }
    true`);
  assert.equal(await readWorker("communityFetches.length"), 24);
  await read(`window.openFixturePost = (open) => {
    const expander = document.querySelector("#contentTextExpander");
    expander.toggleAttribute("collapsed", !open);
    expander.querySelector("#more").hidden = open;
    expander.querySelector("#less").hidden = !open;
  };
  document.querySelector("#contentTextExpander #more").onclick = () => openFixturePost(true);
  document.querySelector("#contentTextExpander #less").onclick = () => openFixturePost(false);
  document.querySelector("#contentTextExpander #more").click(); true`);
  assert.match(await read(`${postBody}.textContent`), /末行译文 https:\/\/example.com/);
  await read(`document.documentElement.setAttribute("dark", "");
    const theme = document.documentElement.style;
    theme.setProperty("--yt-spec-text-secondary", "#b3b3b3");
    theme.setProperty("--yt-spec-text-primary", "#ececec");
    theme.setProperty("--yt-spec-call-to-action", "#8ab4f8"); true`);
  assert.deepEqual(await toggleStyle(detailToggle), ["rgb(179, 179, 179)", "none"]);
  const center = await read(`(() => {
    const button = ${detailToggle};
    button.scrollIntoView({ block: "center" });
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  await moveMouse(center);
  await until(() => read(`${detailToggle}.matches(":hover")`));
  assert.deepEqual(await toggleStyle(detailToggle), ["rgb(236, 236, 236)", "none"]);
  await moveMouse({ x: 1, y: 1 });
  await read(`${detailToggle}.click(); true`);
  assert.equal(await read(`${detailToggle}.textContent`), "显示译文");
  assert.equal(await read(`${postBody}.textContent`), await read("fixtureOriginal"));
  assert.deepEqual(await toggleStyle(detailToggle), ["rgb(179, 179, 179)", "none"]);
  await read(`${detailToggle}.click();
    theme.removeProperty("--yt-spec-text-secondary");
    theme.removeProperty("--yt-spec-text-primary");
    theme.removeProperty("--yt-spec-call-to-action");
    document.querySelector("#contentTextExpander #less").click(); true`);
  await until(() => read(`${detailToggle}.textContent === "查看原文"`));
  assert.deepEqual(await toggleStyle(detailToggle), ["rgb(170, 170, 170)", "none"]);
  await read('document.querySelector("#contentTextExpander #more").click(); true');
  await setting("postDisplayMode", "below");
  await until(() => read(`${translated}.checkVisibility()`));
  assert.equal(await clipped(original), false);
  assert.equal(await clipped(translated), false);
  await read('document.querySelector("#contentTextExpander #less").click(); true');
  await until(preview);
  assert.equal(await clipped(original), true);
  await read('document.querySelector("#contentTextExpander #more").click(); true');
  await until(() =>
    read(`${translated}.innerText.includes("末行译文 https://example.com/story #끝")`)
  );
  assert.equal(await clipped(original), false);
  assert.equal(
    await read(`${translated}.querySelector('a[target="_blank"]').checkVisibility()`),
    true
  );
  assert.equal(
    await read(
      'document.querySelectorAll("#contentTextExpander > :is(#less, #more):not([hidden])").length'
    ),
    1
  );
  assert.equal(
    await read(
      'document.querySelector("#contentTextExpander").nextElementSibling === fixtureNative[4]'
    ),
    true
  );
  assert.equal(await readWorker("communityFetches.length"), 24);
  await setting("postDisplayMode", "replace");
  await until(() => read(`${postBody}.textContent.startsWith("正文译文")`));
  await read(`${postBody}.append(" Expanded paragraph."); true`);
  await until(() => read('!document.querySelector(".ytt-post-translation")'));
  await clickFloating();
  await waitForFeedback("已处理 1 条帖子正文");
  assert.match(await readWorker("communityFetches.at(-1).post"), /Expanded paragraph/);
  assert.match(await read(`${postBody}.textContent`), /展开后的段落。/);
  assert.equal(
    (
      await send({
        type: "TRANSLATE_COMMENT",
        postId: "UgWrong",
        targetLanguage: "zh-CN",
        text: "Wrong post"
      })
    ).ok,
    false
  );
  assert.equal(
    (
      await send({
        type: "TRANSLATE_COMMENT_DRAFT",
        postId: "UgWrong",
        targetLanguage: "en",
        text: "Wrong post"
      })
    ).ok,
    false
  );

  await testCommunityDraftActions({ read, readWorker, mouseClick, until });
  await setting("postDisplayMode", "below");
  await until(() => read(`${translated}.checkVisibility()`));
  await read(`window.addEventListener("popstate", () => {
    document.querySelector("main").innerHTML = location.pathname === "/@fixture/posts"
      ? ${JSON.stringify(postPages["/@fixture/posts"])}
      : ${JSON.stringify(postPages["/post/UgFixture"])};
  }); history.back(); true`);
  await until(() =>
    read(
      'location.pathname.endsWith("/posts") && document.querySelectorAll(".ytt-post-translation").length === 19'
    )
  );
  assert.equal(await read('document.querySelectorAll("ytt-page-translation-button").length'), 1);
  assert.equal(await read('document.querySelectorAll(".ytt-comment-inline-translate").length'), 0);
  await read("history.forward(); true");
  await until(() =>
    read(
      'location.pathname === "/post/UgFixture" && !!document.querySelector(".ytt-post-translation")'
    )
  );
  assert.equal(
    await read(
      'document.querySelectorAll("#contentTextExpander > :is(#less, #more):not([hidden])").length'
    ),
    1
  );
  assert.equal(await preview(), true);
  await activateMain();
  await until(() =>
    read('document.querySelectorAll(".ytt-comment-inline-translate").length === 1')
  );
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState(null, "", "/post/UgOther");
    document.querySelector("main").innerHTML = ${JSON.stringify(postPages["/post/UgOther"])};
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() => read('!document.querySelector(".ytt-comment-inline-translate")'));
  await activateMain();
  await until(() =>
    read('document.querySelectorAll(".ytt-comment-inline-translate").length === 1')
  );
  await reload();
  await until(() => read('!!document.querySelector("#main-editor")'));
  await activateMain();
  await until(() =>
    read('document.querySelectorAll(".ytt-comment-inline-translate").length === 1')
  );
  assert.equal(await readWorker("communityFetches.length"), 27);
  const korean = "가나다라마바사아자차카타파하".repeat(22);
  const traditional = "繁體中文測試第一段。\n第二段說明。\n第三段補充。\n第四段只在展開後出現。";
  const ordinary = "A long sentence about a community post with several things to say ".repeat(12);
  const cards = [
    post("korean", korean, true),
    post("traditional", traditional, true),
    post("ordinary", ordinary, true),
    post("navigation", traditional, true).replace(
      '<button id="less" hidden>Show less</button><button id="more">了解详情</button>',
      '<a id="more" href="/post/UgOther">了解详情</a>'
    ),
    post("short", "Short text")
  ].join("");
  await readWorker(`globalThis.fetch = async (url, options) => {
    const {post} = JSON.parse(JSON.parse(options.body).messages[1].content);
    communityFetches.push({post});
    const translation = post.startsWith("가나다") || post.startsWith("A long")
      ? "这是一段会在窄容器中持续换行的中文译文".repeat(22)
      : "译文 " + post.replaceAll("繁體", "繁体").replace("展開", "展开");
    return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({translation})}}]});
  }; true`);
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState(null, "", "/@fixture/posts");
    document.querySelector("main").innerHTML = ${JSON.stringify(cards)};
    for (const card of document.querySelectorAll("[data-fixture]")) {
      card.style.width = "260px";
      const expand = card.querySelector("#more");
      const collapse = card.querySelector("#less");
      if (collapse) {
        function show(open) {
          card.querySelector("ytd-expander").toggleAttribute("collapsed", !open);
          expand.hidden = open;
          collapse.hidden = !open;
        }
        expand.onclick = () => show(true);
        collapse.onclick = () => show(false);
      }
    }
    document.querySelector('[data-fixture="ordinary"] #content').style.paddingBottom = "44px";
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await clickFloating();
  await waitForFeedback("已处理 5 条帖子正文");
  const requestsAfterTranslation = await readWorker("communityFetches.length");
  for (const id of ["korean", "traditional", "ordinary", "navigation"]) {
    const card = `document.querySelector('[data-fixture="${id}"]')`;
    const previewBox = `${card}.querySelector(".ytt-post-translation > div")`;
    const originalBox = `${card}.querySelector("#content")`;
    assert.equal(await read(`getComputedStyle(${previewBox}).webkitLineClamp`), "2");
    assert.equal(await read(`${previewBox}.clientHeight <= 44`), true);
    if (id === "traditional") {
      assert.equal(await read(`${previewBox}.innerText.includes("第四段")`), false);
    }
    const open = id === "navigation" ? ".ytt-post-translation button" : "button#more";
    const close = id === "navigation" ? open : "button#less";
    await read(`${card}.querySelector("${open}").click(); true`);
    await until(() =>
      read(`getComputedStyle(${previewBox}).webkitLineClamp === "none" &&
      ${originalBox}.scrollHeight === ${originalBox}.clientHeight`)
    );
    if (id === "navigation") {
      assert.equal(await read(`${card}.querySelector("a#more").pathname`), "/post/UgOther");
    }
    await read(`${card}.querySelector("${close}").click(); true`);
    await until(() => read(`getComputedStyle(${previewBox}).webkitLineClamp === "2"`));
  }
  assert.equal(
    await read(`document.querySelector('[data-fixture="short"] button:not([hidden])') === null`),
    true
  );
  assert.equal(await readWorker("communityFetches.length"), requestsAfterTranslation);
  await setting("postDisplayMode", "replace");
  const shortToggle = toggleFor("short");
  await until(() => read(`${shortToggle}?.checkVisibility()`));
  await read(`document.documentElement.removeAttribute("dark");
    document.documentElement.style.colorScheme = "dark"; true`);
  assert.deepEqual(await toggleStyle(shortToggle), ["rgb(170, 170, 170)", "none"]);
  await read(`${shortToggle}.click(); true`);
  assert.equal(await read(`${shortToggle}.textContent`), "显示译文");
  assert.deepEqual(await toggleStyle(shortToggle), ["rgb(170, 170, 170)", "none"]);
  await read(
    `document.querySelector('[data-fixture="short"]').outerHTML = ${JSON.stringify(post("short", "Short text"))}; true`
  );
  await until(() => read(`${shortToggle}?.textContent === "查看原文"`));
  await read('document.documentElement.style.removeProperty("color-scheme"); true');
  assert.deepEqual(await toggleStyle(shortToggle), ["rgb(96, 96, 96)", "none"]);
  assert.equal(await readWorker("communityFetches.length"), requestsAfterTranslation);
  console.log("Community post, comment, reply, composer and navigation fixture tests passed");
}

export async function testChannelHomeCommunityPosts({
  browse,
  read,
  readWorker,
  readSettings,
  send,
  clickFloating,
  waitForFeedback,
  until,
  reload
}) {
  const setting = (id, value) =>
    readSettings(`(() => {
      const control = document.getElementById(${JSON.stringify(id)});
      if (control.matches("fieldset")) {
        control.querySelector('input[value="' + ${JSON.stringify(value)} + '"]').click();
        return true;
      }
      control.value = ${JSON.stringify(value)};
      control.dispatchEvent(new Event("change"));
      return true;
    })()`);

  await until(() => readSettings('!document.querySelector("#postBatchSize").disabled'));
  await setting("postBatchSize", "20");
  await setting("postDisplayMode", "below");
  await readWorker(`(async () => {
    await chrome.storage.local.set({ uiLanguage: "zh-CN", modelId: YTT.Constants.DEEPSEEK_MODEL_ID });
    globalThis.channelHomePostFetches = [];
    globalThis.fetch = async (url, options) => {
      const body = JSON.parse(options.body);
      const payload = JSON.parse(body.messages[1].content);
      channelHomePostFetches.push(payload);
      return Response.json({
        choices: [{
          finish_reason: "stop",
          message: { content: JSON.stringify({ translation: "译帖 " + payload.post }) }
        }]
      });
    };
  })()`);
  await until(() =>
    readWorker('getPostSettings().then((s) => s.count === 20 && s.displayMode === "below")')
  );

  await browse("/@channelposts", false);
  await until(() => read('document.querySelectorAll("[data-home-post]").length === 4'));
  assert.equal(await read('document.querySelector("#channel-trailer").muted'), true);
  assert.equal(await readWorker("channelHomePostFetches.length"), 0);

  // 记录翻译前长文卡片的原生高度与正文尺寸，用于校验覆盖后卡片高度零增长、零溢出
  const beforeClampedMetrics = await read(`(() => {
    const card = document.querySelector('[data-home-post="clamped"]');
    const body = card.querySelector("#home-content-text");
    return {
      cardHeight: card.getBoundingClientRect().height,
      bodyHeight: body.getBoundingClientRect().height
    };
  })()`);

  // 在全局 postDisplayMode === "below" 下点击悬浮按钮：频道首页仍强制仅显示原位译文、无切换按钮与占位
  await clickFloating();
  await waitForFeedback("当前没有检测到可翻译的标题，已处理 4 条帖子正文");
  assert.equal(await readWorker("channelHomePostFetches.length"), 4);
  assert.equal(
    await readWorker(
      'channelHomePostFetches.some(({ post }) => post.includes("Hidden decoy text"))'
    ),
    false
  );
  assert.equal(
    await read('document.querySelectorAll("[data-home-post] .ytt-post-translation").length'),
    0
  );

  // 校验卡片 1：原位覆盖译文，保留原生链接、Emoji、图片与点赞/评论/分享按钮，无任何切换按钮
  assert.equal(
    await read(`(() => {
      const card = document.querySelector('[data-home-post="shared"]');
      const body = card.querySelector("#home-content-text");
      const like = card.querySelector(".fixture-like");
      let liked = false;
      like.addEventListener("click", () => { liked = true; }, { once: true });
      like.click();
      return body.textContent === "译帖 Channel home shared post #music 🎵" &&
        body.querySelector("a")?.getAttribute("href") === "/hashtag/music" &&
        card.querySelector(".ytt-post-translation") === null &&
        Boolean(card.querySelector('#content-attachment img[alt="Card photo"]')) &&
        liked &&
        card.querySelector(".fixture-comment").checkVisibility() &&
        card.querySelector(".fixture-share").checkVisibility();
    })()`),
    true
  );

  // 校验卡片 2：长译文继承原生 2 行截断，卡片与正文高度不变，无文字溢出，与底部操作栏零重叠，且保留详情链接
  assert.equal(
    await read(`(() => {
      const card = document.querySelector('[data-home-post="clamped"]');
      const body = card.querySelector("#home-content-text");
      const toolbar = card.querySelector("#toolbar");
      const cardRect = card.getBoundingClientRect();
      const bodyRect = body.getBoundingClientRect();
      const toolbarRect = toolbar.getBoundingClientRect();
      const style = getComputedStyle(body);
      return body.textContent.startsWith("译帖 First line") &&
        card.querySelector(".ytt-post-translation") === null &&
        card.querySelector("a.card-post-link")?.getAttribute("href") === "/post/UgChannelShared" &&
        style.webkitLineClamp === "2" &&
        style.overflowY === "hidden" &&
        body.scrollHeight > body.clientHeight &&
        Math.abs(cardRect.height - ${beforeClampedMetrics.cardHeight}) < 0.5 &&
        Math.abs(bodyRect.height - ${beforeClampedMetrics.bodyHeight}) < 0.5 &&
        bodyRect.bottom <= toolbarRect.top &&
        toolbar.querySelector(".fixture-like").checkVisibility();
    })()`),
    true
  );

  // 切换宽度适配：缩窄卡片宽度后仍维持 2 行截断且与底部操作栏零重叠
  assert.equal(
    await read(`(() => {
      const card = document.querySelector('[data-home-post="clamped"]');
      card.style.width = "220px";
      const body = card.querySelector("#home-content-text");
      const toolbar = card.querySelector("#toolbar");
      const ok = body.getBoundingClientRect().height <= 40.5 &&
        body.scrollHeight > body.clientHeight &&
        body.getBoundingClientRect().bottom <= toolbar.getBoundingClientRect().top;
      card.style.width = "320px";
      return ok;
    })()`),
    true
  );

  // 切换 postDisplayMode（replace ↔ below）不改变频道首页纯译文覆盖呈现，且零额外请求
  await setting("postDisplayMode", "replace");
  await until(() => readWorker('getPostSettings().then((s) => s.displayMode === "replace")'));
  assert.equal(
    await read('document.querySelectorAll("[data-home-post] .ytt-post-translation").length'),
    0
  );
  assert.equal(
    await read('document.querySelector(\'[data-home-post="shared"] #home-content-text\').textContent'),
    "译帖 Channel home shared post #music 🎵"
  );
  await setting("postDisplayMode", "below");
  await until(() => readWorker('getPostSettings().then((s) => s.displayMode === "below")'));
  assert.equal(
    await read('document.querySelectorAll("[data-home-post] .ytt-post-translation").length'),
    0
  );
  assert.equal(
    await read('document.querySelector(\'[data-home-post="shared"] #home-content-text\').textContent'),
    "译帖 Channel home shared post #music 🎵"
  );
  assert.equal(await readWorker("channelHomePostFetches.length"), 4);

  // 横向滚动 / 动态追加卡片：已有缓存自动原位恢复（零请求、无按钮），新卡片点击后再翻译
  await read(`(() => {
    const carousel = document.querySelector("#channel-posts-carousel");
    carousel.scrollLeft = 400;
    carousel.insertAdjacentHTML("beforeend", ${JSON.stringify(channelHomePostCard("dynamic-cached", channelHomeSharedText))});
    carousel.insertAdjacentHTML("beforeend", ${JSON.stringify(channelHomePostCard("dynamic-new", "Dynamically loaded carousel post"))});
    return true;
  })()`);
  await until(() =>
    read(
      'document.querySelector(\'[data-home-post="dynamic-cached"] #home-content-text\').textContent === "译帖 Channel home shared post #music 🎵"'
    )
  );
  assert.equal(
    await read('document.querySelectorAll("[data-home-post] .ytt-post-translation").length'),
    0
  );
  assert.equal(await readWorker("channelHomePostFetches.length"), 4);
  await clickFloating();
  await waitForFeedback("当前没有检测到可翻译的标题，已处理 1 条帖子正文");
  assert.equal(await readWorker("channelHomePostFetches.length"), 5);
  assert.equal(
    await read('document.querySelectorAll("[data-home-post] .ytt-post-translation").length'),
    0
  );

  // SPA 跳转至独立「帖子」标签页（当前为 below 双语设置）：完整帖子复用缓存（零请求）并保留双语显示，截断预览不污染完整正文缓存
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState(null, "", "/@channelposts/posts");
    document.querySelector("main").innerHTML = ${JSON.stringify(postPages["/@channelposts/posts"])};
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() =>
    read(
      'document.querySelector(\'[data-fixture="tab-shared"] .ytt-post-translation > div\')?.textContent === "译帖 Channel home shared post #music 🎵"'
    )
  );
  assert.equal(
    await read('document.querySelector(\'[data-fixture="tab-shared"] #content-text\').textContent'),
    "Channel home shared post #music 🎵"
  );
  assert.equal(
    await read('document.querySelector(\'[data-fixture="tab-full"] #content-text\').textContent'),
    "Truncated home preview text"
  );
  assert.equal(
    await read('document.querySelector(\'[data-fixture="tab-full"] .ytt-post-translation\')'),
    null
  );
  assert.equal(await readWorker("channelHomePostFetches.length"), 5);

  // SPA 跳转至帖子详情页并切换 replace 模式：复用同一缓存（零请求），仍可通过「查看原文」恢复原文
  await setting("postDisplayMode", "replace");
  await until(() => readWorker('getPostSettings().then((s) => s.displayMode === "replace")'));
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState(null, "", "/post/UgChannelShared");
    document.querySelector("main").innerHTML = ${JSON.stringify(postPages["/post/UgChannelShared"])};
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() =>
    read(
      'document.querySelector(\'[data-fixture="detail-shared"] #content-text\').textContent === "译帖 Channel home shared post #music 🎵"'
    )
  );
  await read('document.querySelector(\'[data-fixture="detail-shared"] .ytt-post-translation > button\').click(); true');
  await until(() =>
    read(
      'document.querySelector(\'[data-fixture="detail-shared"] #content-text\').textContent === "Channel home shared post #music 🎵"'
    )
  );
  assert.equal(await readWorker("channelHomePostFetches.length"), 5);

  await read(
    `window.detailPostToggle = document.querySelector('[data-fixture="detail-shared"] .ytt-post-translation > button'); true`
  );
  for (const [locale, label] of [
    ["en", "Show translation"],
    ["ja", "翻訳を表示"],
    ["ko", "번역 보기"],
    ["zh-CN", "显示译文"]
  ]) {
    await readWorker(`chrome.storage.local.set({ uiLanguage: "${locale}" })`);
    await until(() => read(`detailPostToggle.textContent === ${JSON.stringify(label)}`));
    assert.equal(
      await read(
        `document.querySelector('[data-fixture="detail-shared"] .ytt-post-translation > button') === detailPostToggle`
      ),
      true
    );
    assert.equal(
      await read(
        `document.querySelector('[data-fixture="detail-shared"] #content-text').textContent`
      ),
      "Channel home shared post #music 🎵"
    );
  }
  assert.equal(await readWorker("channelHomePostFetches.length"), 5);

  // SPA 跳转至频道 /videos 标签页：不授权、不挂载帖子译文且保持静音
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState(null, "", "/@channelposts/videos");
    document.querySelector("main").innerHTML = ${JSON.stringify(postPages["/@channelposts/videos"])};
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() => read('document.querySelectorAll(".ytt-post-translation").length === 0'));
  assert.equal(await read('document.querySelector("#channel-videos-preview").muted'), true);
  assert.equal(
    (
      await send({
        type: "LOOKUP_COMMUNITY_POSTS",
        texts: ["Should never translate on videos tab"],
        targetLanguage: "zh-CN",
        modelId: "deepseek-flash",
        routeKey: "/@channelposts/videos"
      })
    ).ok,
    false
  );

  // SPA 跳转至 /featured 频道首页并刷新：零请求原位恢复缓存、零切换按钮且保持静音
  await read(`window.dispatchEvent(new Event("yt-navigate-start"));
    history.pushState(null, "", "/@channelposts/featured");
    document.querySelector("main").innerHTML = ${JSON.stringify(postPages["/@channelposts/featured"])};
    window.dispatchEvent(new Event("yt-navigate-finish")); true`);
  await until(() =>
    read(
      'document.querySelector(\'[data-home-post="shared"] #home-content-text\').textContent === "译帖 Channel home shared post #music 🎵" && document.querySelector(\'[data-home-post="offscreen"] #home-content-text\').textContent === "译帖 Offscreen horizontal card post"'
    )
  );
  assert.equal(
    await read('document.querySelectorAll("[data-home-post] .ytt-post-translation").length'),
    0
  );
  assert.equal(await read('document.querySelector("#channel-trailer").muted'), true);
  assert.equal(await readWorker("channelHomePostFetches.length"), 5);

  await reload();
  await until(() =>
    read(
      'document.querySelector(\'[data-home-post="shared"] #home-content-text\').textContent === "译帖 Channel home shared post #music 🎵" && document.querySelector(\'[data-home-post="offscreen"] #home-content-text\').textContent === "译帖 Offscreen horizontal card post"'
    )
  );
  assert.equal(
    await read('document.querySelectorAll("[data-home-post] .ytt-post-translation").length'),
    0
  );
  assert.equal(await read('document.querySelector("#channel-trailer").muted'), true);
  assert.equal(await readWorker("channelHomePostFetches.length"), 5);

  // 无帖子卡片的频道首页点击悬浮按钮不误报「没有新的帖子正文译文」
  await read('document.querySelector("#channel-posts-shelf").remove(); true');
  await clickFloating();
  await waitForFeedback("当前没有检测到可翻译的标题");
  assert.equal(
    await read('document.querySelector("ytt-page-translation-button") !== null'),
    true
  );

  console.log("Channel home community post fixture tests passed");
}
