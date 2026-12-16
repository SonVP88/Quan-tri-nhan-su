import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isAuthenticated()) {
    if (authService.currentUser()?.mustChangePassword && !state.url.startsWith('/profile')) {
      return router.createUrlTree(['/profile']);
    }
    return true;
  }

  return router.createUrlTree(['/login']);
};

export const guestGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (!authService.isAuthenticated()) {
    return true;
  }

  return router.createUrlTree(['/dashboard']);
};

export const roleGuard: CanActivateFn = (route) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const allowedRoles = route.data?.['roles'] as string[] | undefined;
  const requiredPermissions = route.data?.['permissions'] as string[] | undefined;

  if ((!allowedRoles || allowedRoles.length === 0) && (!requiredPermissions || requiredPermissions.length === 0)) {
    return true;
  }

  if (allowedRoles && allowedRoles.length > 0 && authService.hasRole(allowedRoles)) {
    return true;
  }

  if (requiredPermissions && requiredPermissions.some((p) => authService.hasPermission(p))) {
    return true;
  }

  return router.createUrlTree(['/403']);
};
