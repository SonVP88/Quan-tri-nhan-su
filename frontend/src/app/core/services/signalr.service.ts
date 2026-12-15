import { Injectable, inject, signal } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';
import { ToastService } from './toast.service';
import { NotificationItem } from '../models/approval.model';

@Injectable({ providedIn: 'root' })
export class SignalRService {
  private readonly authService = inject(AuthService);
  private readonly toastService = inject(ToastService);

  private hubConnection?: signalR.HubConnection;
  readonly incomingNotification = signal<NotificationItem | null>(null);

  startConnection(): void {
    const token = this.authService.getAccessToken();
    if (!token || this.hubConnection?.state === signalR.HubConnectionState.Connected) return;

    const hubUrl = environment.apiUrl.replace(/\/api$/, '') + '/hubs/notifications';
    this.hubConnection = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl, { accessTokenFactory: () => this.authService.getAccessToken() ?? '' })
      .withAutomaticReconnect()
      .build();

    this.hubConnection.on('ReceiveNotification', (notification: NotificationItem) => {
      this.incomingNotification.set(notification);
      this.toastService.show(notification.title, notification.message, 'info', 6000);
    });

    this.hubConnection.start().catch(() => {
      // Fallback polling remains active in MainLayout if backend is offline
    });
  }

  stopConnection(): void {
    this.hubConnection?.stop().catch(() => {});
    this.hubConnection = undefined;
  }
}

