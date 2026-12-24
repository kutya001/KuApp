'use strict';
/* ======================================================================
   BOOT
   ====================================================================== */
if(KuCloud.user) openCloudMarket();
else{
  loadDB();
  const savedUid=lsGet('stroymarket_uid');
  if(savedUid){
    currentUser=getUser(savedUid);
    if(currentUser) enterPlatform();
  }
}
