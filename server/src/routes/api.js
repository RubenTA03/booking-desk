// Resources, bookings and admin endpoints. Every handler is a thin layer over the shared service,
// which validates the input and checks permissions using req.user.
import express from 'express';
import { handle } from '../http.js';

export function apiRouter({ db, service }) {
  const router = express.Router();
  const deleteUserSessions = db.prepare('DELETE FROM sessions WHERE user_id = ?');

  // ----- resources -----
  router.get('/resources', handle((req) => ({ items: service.listResources(req.user, req.query) })));
  router.get('/resources/:id', handle((req) => ({ resource: service.getResource(req.user, req.params.id) })));
  router.post('/resources', handle((req, res) => {
    const resource = service.createResource(req.user, req.body);
    res.status(201);
    return { resource };
  }));
  router.patch('/resources/:id', handle((req) => ({ resource: service.updateResource(req.user, req.params.id, req.body) })));
  router.delete('/resources/:id', handle((req) => service.deleteResource(req.user, req.params.id)));
  router.get('/availability', handle((req) => ({ items: service.availability(req.user, req.query) })));

  // ----- bookings -----
  router.get('/bookings', handle((req) => ({ items: service.listBookings(req.user, req.query) })));
  router.get('/bookings/mine', handle((req) => ({ items: service.myBookings(req.user, req.query) })));
  router.get('/bookings/:id', handle((req) => ({ booking: service.getBooking(req.user, req.params.id) })));
  router.post('/bookings', handle((req, res) => {
    const items = service.createBooking(req.user, req.body);
    res.status(201);
    return { items };
  }));
  router.patch('/bookings/:id', handle((req) => ({ booking: service.updateBooking(req.user, req.params.id, req.body) })));
  router.delete('/bookings/:id', handle((req) => service.cancelBooking(req.user, req.params.id, { series: req.query.series === 'true' })));

  // ----- admin -----
  router.get('/admin/users', handle((req) => ({ items: service.listUsers(req.user) })));
  router.patch('/admin/users/:id', handle((req) => {
    const user = service.updateUser(req.user, req.params.id, req.body);
    if (!user.active) deleteUserSessions.run(user.id); // a deactivated account is logged out everywhere
    return { user };
  }));
  router.get('/admin/bookings', handle((req) => ({ items: service.adminBookings(req.user, req.query) })));
  router.get('/admin/stats', handle((req) => service.stats(req.user, req.query)));
  router.get('/admin/audit', handle((req) => service.auditLog(req.user, req.query)));

  return router;
}
