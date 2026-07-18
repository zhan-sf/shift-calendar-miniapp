App<IAppOption>({
  globalData: {
    env: "cloud1-d4gh03yhsfa8a7b17",
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error("请使用 2.2.3 或以上基础库");
      return;
    }
    wx.cloud.init({
      env: this.globalData.env,
      traceUser: true,
    });
  },
});
