(function () {
  "use strict";

  function respond(event) {
    const browse = event.target;
    if (!(browse instanceof Element) || !browse.matches('ytd-browse[page-subtype="channels"]')) {
      return;
    }
    // data 属于活跃的 browse 实例，静态 canonical 和 ytInitialData 在 SPA 中可能过期。
    const data = browse.data;
    const header = data?.header?.pageHeaderRenderer;
    const model = header?.content?.pageHeaderViewModel;
    const name = model?.title?.dynamicTextViewModel?.text?.content;
    const tabs = data?.contents?.twoColumnBrowseResultsRenderer?.tabs;
    const selected = Array.isArray(tabs)
      ? tabs.find((tab) => tab?.tabRenderer?.selected === true)?.tabRenderer?.endpoint
      : null;
    const fields = {
      name,
      path: selected?.commandMetadata?.webCommandMetadata?.url,
      base: selected?.browseEndpoint?.canonicalBaseUrl,
      browseId: selected?.browseEndpoint?.browseId,
      externalId: data?.metadata?.channelMetadataRenderer?.externalId
    };
    const forDescription = event.type === "ytt-channel-description-identity-request";
    if (forDescription) {
      const command =
        model?.description?.descriptionPreviewViewModel?.rendererContext?.commandContext?.onTap
          ?.innertubeCommand;
      fields.panelId =
        command?.showEngagementPanelEndpoint?.engagementPanel?.engagementPanelSectionListRenderer?.targetId;
    }
    const payload = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => typeof value === "string" && value.length <= 512)
    );
    browse.dispatchEvent(
      new CustomEvent(
        forDescription
          ? "ytt-channel-description-identity-response"
          : "ytt-channel-identity-response",
        {
          detail: JSON.stringify(payload)
        }
      )
    );
  }

  document.addEventListener("ytt-channel-identity-request", respond, true);
  document.addEventListener("ytt-channel-description-identity-request", respond, true);
})();
