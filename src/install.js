// The browser may disguise its platform. The guide always allows manual selection.
function installGuideFor({userAgent:ua,platform,maxTouchPoints,userAgentData}){
  if(/iPhone|iPod|iPad/.test(ua) || (platform==='MacIntel' && maxTouchPoints>1))return 'ios';
  const firefox=/Firefox\//.test(ua);
  if(/Android/.test(ua) || userAgentData?.platform==='Android'){
    if(firefox)return 'androidFirefox';
    if(/; wv\)|FBAV|Instagram|SamsungBrowser|EdgA|OPR\//.test(ua))return 'androidOther';
    return /Chrome\//.test(ua)?'android':'androidOther';
  }
  const windows=/Windows/.test(ua) || /^Win/.test(platform);
  if(windows && firefox)return 'windowsFirefox';
  if(/Edg\//.test(ua))return /Linux/.test(ua)?'linuxEdge':'edge';
  if(windows)return /Chrome\//.test(ua)?'windowsChrome':'edge';
  if(/Macintosh/.test(ua) && !/Chrome\//.test(ua))return 'mac';
  if(/Linux/.test(ua) && firefox)return 'linuxFirefox';
  if(/Linux/.test(ua))return 'linux';
  return 'desktop';
}

function getInstallGuides(tr){
  const chromeSteps=[
    tr('chromeIcon'),
    tr('chromeMenu'),
    tr('chromeConfirm')
  ];
  const edgeSteps=[
    tr('edgeIcon'),
    tr('edgeMenu'),
    tr('edgeConfirm')
  ];
  return {
    ios:['iPhone & iPad · Safari',
      tr('iosShare'),
      tr('iosAdd'),
      tr('iosConfirm')],
    android:['Android · Chrome',
      tr('androidMenu'),
      tr('androidAdd'),
      tr('androidConfirm')],
    androidFirefox:['Android · Firefox',
      tr('androidFirefoxMenu'),
      tr('androidFirefoxAdd'),
      tr('androidFirefoxConfirm')],
    androidOther:[tr('androidOther'),
      tr('androidOpen'),
      tr('androidFind'),
      tr('androidFallback')],
    edge:['Windows · Edge',...edgeSteps],
    windowsChrome:['Windows · Chrome',...chromeSteps],
    windowsFirefox:['Windows · Firefox',
      tr('firefoxIcon'),
      tr('firefoxPin'),
      tr('firefoxFallback')],
    linux:['Linux · Chrome / Chromium',
      tr('linuxOpen'),...chromeSteps],
    linuxEdge:['Linux · Edge',...edgeSteps],
    linuxFirefox:['Linux · Firefox',
      tr('linuxBookmark'),
      tr('linuxApp'),
      tr('linuxConfirm')],
    mac:['Mac · Safari',
      tr('macOpen'),
      tr('macMenu'),
      tr('macConfirm')],
    desktop:[tr('desktop'),...chromeSteps]
  };
}
