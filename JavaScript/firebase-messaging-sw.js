importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js')
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js')
importScripts('/firebase-config.js')

firebase.initializeApp(self.packhouseFirebaseConfig)

firebase.messaging().onBackgroundMessage(payload => {
  const title = payload.notification?.title || 'Packhouse update'
  const options = {
    body: payload.notification?.body || 'You have a new packhouse notification.',
    icon: '/images/logonman.png',
  }
  self.registration.showNotification(title, options)
})
