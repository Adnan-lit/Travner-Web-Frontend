import { TestBed } from '@angular/core/testing';
import { Client, IMessage, StompConfig, StompSubscription } from '@stomp/stompjs';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from './auth.service';
import { ChatService } from './chat.service';
import { STOMP_CLIENT_FACTORY, WebSocketService } from './websocket.service';

interface FakeSubscription {
  destination: string;
  callback: (message: IMessage) => void;
  handle: { id: string; unsubscribe: jasmine.Spy };
}

/** Stands in for a STOMP client: records subscriptions and lets a test connect or drop it. */
class FakeStompClient {
  connected = false;
  connectHeaders: Record<string, string> = {};
  onConnect: (frame: unknown) => void = () => undefined;
  onWebSocketClose: (event?: unknown) => void = () => undefined;
  onWebSocketError: (event?: unknown) => void = () => undefined;
  onStompError: (frame?: unknown) => void = () => undefined;
  readonly activate = jasmine.createSpy('activate');
  readonly deactivate = jasmine.createSpy('deactivate');
  readonly publish = jasmine.createSpy('publish');
  readonly subscriptions: FakeSubscription[] = [];
  private nextId = 0;

  constructor(readonly config: StompConfig) {}

  subscribe(destination: string, callback: (message: IMessage) => void): StompSubscription {
    const handle = { id: `sub-${this.nextId++}`, unsubscribe: jasmine.createSpy('unsubscribe') };
    this.subscriptions.push({ destination, callback, handle });
    return handle as unknown as StompSubscription;
  }

  simulateConnect(): void {
    this.connected = true;
    this.onConnect({});
  }

  simulateDrop(): void {
    this.connected = false;
    this.onWebSocketClose();
  }
}

describe('WebSocketService', () => {
  let service: WebSocketService;
  let clients: FakeStompClient[];
  let accessToken$: BehaviorSubject<string | null>;
  let chat: jasmine.SpyObj<ChatService>;

  const latest = () => clients[clients.length - 1];
  const destinations = (client: FakeStompClient, from = 0) =>
    client.subscriptions.slice(from).map((subscription) => subscription.destination);

  beforeEach(() => {
    clients = [];
    accessToken$ = new BehaviorSubject<string | null>('t1');
    chat = jasmine.createSpyObj('ChatService', ['addMessageToCache', 'updateTypingIndicator']);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: STOMP_CLIENT_FACTORY,
          useValue: (config: StompConfig) => {
            const client = new FakeStompClient(config);
            clients.push(client);
            return client as unknown as Client;
          },
        },
        { provide: AuthService, useValue: { accessToken$, getAccessToken: () => accessToken$.value } },
        { provide: ChatService, useValue: chat },
      ],
    });
    service = TestBed.inject(WebSocketService);
  });

  /** Connects, then opens a conversation; returns the connected client. */
  function connectedTo(conversationId: string): FakeStompClient {
    service.connect();
    latest().simulateConnect();
    service.subscribeToConversation(conversationId);
    return latest();
  }

  it('subscribes to a conversation chosen before the socket connected', () => {
    service.connect();
    service.subscribeToConversation('c1');
    latest().simulateConnect();

    expect(destinations(latest())).toEqual(
      jasmine.arrayContaining(['/topic/conversation/c1', '/topic/conversation/c1/typing']),
    );
  });

  it('re-subscribes after the connection drops and returns', () => {
    const client = connectedTo('c1');
    client.simulateDrop();
    const before = client.subscriptions.length;

    client.simulateConnect();

    expect(destinations(client, before).filter((destination) => destination === '/topic/conversation/c1')).toEqual([
      '/topic/conversation/c1',
    ]);
  });

  it('delivers each message once after a reconnect', () => {
    const client = connectedTo('c1');
    client.simulateDrop();
    const before = client.subscriptions.length;
    client.simulateConnect();

    const body = JSON.stringify({ id: 'm1', conversationId: 'c1', content: 'hi' });
    client.subscriptions
      .slice(before)
      .filter((subscription) => subscription.destination === '/topic/conversation/c1')
      .forEach((subscription) => subscription.callback({ body } as IMessage));

    expect(chat.addMessageToCache).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes through the subscription handles', () => {
    const client = connectedTo('c1');
    const handles = client.subscriptions
      .filter((subscription) => subscription.destination.startsWith('/topic/conversation/c1'))
      .map((subscription) => subscription.handle);

    service.unsubscribeFromConversation('c1');

    expect(handles.length).toBe(2);
    handles.forEach((handle) => expect(handle.unsubscribe).toHaveBeenCalled());
    client.simulateDrop();
    const before = client.subscriptions.length;
    client.simulateConnect();
    expect(destinations(client, before)).not.toContain('/topic/conversation/c1');
  });

  it('keeps conversations across a token refresh', () => {
    const first = connectedTo('c1');

    accessToken$.next('t2');

    expect(clients.length).toBe(2);
    expect(first.deactivate).toHaveBeenCalled();
    latest().simulateConnect();
    expect(destinations(latest())).toContain('/topic/conversation/c1');
  });

  it('emits reconnected$ only after the first connection', () => {
    let reconnects = 0;
    service.reconnected$.subscribe(() => reconnects++);

    service.connect();
    latest().simulateConnect();
    expect(reconnects).toBe(0);

    latest().simulateDrop();
    latest().simulateConnect();
    expect(reconnects).toBe(1);
  });

  it('keeps one client when connect is called again before it connects', () => {
    service.connect();
    service.connect();

    expect(clients.length).toBe(1);
  });

  it('forgets conversations on disconnect', () => {
    connectedTo('c1');

    service.disconnect();
    service.connect();
    latest().simulateConnect();

    expect(destinations(latest())).not.toContain('/topic/conversation/c1');
  });
});
