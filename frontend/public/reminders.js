self.addEventListener('push', event => {
    event.waitUntil(self.registration.showNotification('FruiQ · Daily check', {
        body: 'Your shared kitchen has produce to check.',
        tag: 'fruiq-check',
    }))
})

self.addEventListener('notificationclick', event => {
    event.notification.close()
    event.waitUntil(self.clients.openWindow('/#/fridge'))
})
