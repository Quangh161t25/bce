(() => {
  const tab=document.getElementById('tab-hh-api'),frame=document.getElementById('hh-api-frame');
  function load(){
    if (!tab || !frame || tab.hidden) return;
    // Với iframe chưa có thuộc tính src, iframe.src có thể tự trả về URL của
    // trang cha trong một số phiên bản Chrome. Khi đó điều kiện `!frame.src`
    // bị sai và module không bao giờ được nạp.
    if (!frame.getAttribute('src')) {
      frame.setAttribute('src', chrome.runtime.getURL('extension/hh-api/app.html'));
    }
  }
  new MutationObserver(load).observe(tab,{attributes:true,attributeFilter:['hidden','class','style']});
  document.getElementById('hh-api-open').onclick=()=>window.openSellerHub('hh-api');load();
})();
// Mở extension: nếu đã quá giờ tự cập nhật Hàng hoàn API mà hôm nay chưa chạy thì chạy bù
chrome.runtime.sendMessage({ type: 'HH_API_AUTO_CHECK' }).catch(() => {});
