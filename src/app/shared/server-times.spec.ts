import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminDashboardComponent } from '../components/admin/admin-dashboard/admin-dashboard.component';
import { OrderManagementComponent } from '../components/admin/order-management/order-management.component';
import { UserManagementComponent } from '../components/admin/user-management/user-management.component';
import { ChatComponent } from '../components/chat/chat.component';
import { OrderDetailComponent } from '../components/marketplace/order-detail/order-detail.component';
import { OrderListComponent } from '../components/marketplace/order-list/order-list.component';
import { PublicProfileComponent } from '../components/user/public-profile/public-profile.component';
import { ChatMessage, ConversationWithParticipants } from '../models/chat.model';

/**
 * The server sends times without a zone, and they are UTC (see parseServerDate). So every page that shows one
 * must show the same for "2026-12-14T20:30:00" as for "2026-12-14T20:30:00Z". Dates a traveler typed, such as trip
 * dates, are not covered: those are local times and stay as typed.
 */
describe('pages that show server times', () => {
  type Show = (time: string) => string | null;

  function open<T>(page: Type<T>): T {
    TestBed.configureTestingModule({
      imports: [page],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.overrideComponent(page, { set: { template: '' } });
    return TestBed.createComponent(page).componentInstance;
  }

  const message = (createdAt: string): ChatMessage => ({ senderId: 'u1', createdAt }) as ChatMessage;

  // 20:30 UTC is 02:30 the next day in Bangladesh, so a date-only format shows the mistake too
  const pages: Record<string, () => Show> = {
    'order list': () => {
      const page = open(OrderListComponent);
      return (time) => page.formatDate(time);
    },
    'order page': () => {
      const page = open(OrderDetailComponent);
      return (time) => page.formatDate(time);
    },
    'public profile': () => {
      const page = open(PublicProfileComponent);
      return (time) => page.formatDate(time);
    },
    'admin: users': () => {
      const page = open(UserManagementComponent);
      return (time) => page.formatDate(time);
    },
    'admin: orders': () => {
      const page = open(OrderManagementComponent);
      return (time) => page.formatDate(time);
    },
    'chat: message time': () => {
      const page = open(ChatComponent);
      return (time) => page.getMessageTime(message(time));
    },
    'chat: conversation list': () => {
      const page = open(ChatComponent);
      return (time) => page.getConversationTime({ lastMessageAt: time } as ConversationWithParticipants);
    },
    'chat: day separator': () => {
      const page = open(ChatComponent);
      return (time) => {
        page.messages = [message(time)];
        return page.dayLabel(0);
      };
    },
  };

  for (const [name, openPage] of Object.entries(pages)) {
    it(`${name}: a time without a zone is read as UTC`, () => {
      const show = openPage();
      const shown = show('2026-12-14T20:30:00');

      expect(shown).toBeTruthy();
      expect(shown).not.toContain('Invalid');
      expect(shown).toBe(show('2026-12-14T20:30:00Z'));
    });
  }

  it('chat: a new day starts where the local day changes, not the UTC one', () => {
    const page = open(ChatComponent);
    const labelOfSecond = (zone: string): string | null => {
      // 17:00 and 19:00 UTC are either side of midnight in Bangladesh
      page.messages = [message(`2026-12-14T17:00:00${zone}`), message(`2026-12-14T19:00:00${zone}`)];
      return page.dayLabel(1);
    };

    expect(labelOfSecond('')).toBe(labelOfSecond('Z'));
  });

  it('admin: new users count days from when they joined', () => {
    const page = open(AdminDashboardComponent);
    const joined = new Date(Date.now() - 20 * 3_600_000).toISOString();

    expect(page.joined(joined.replace('Z', ''))).toBe(page.joined(joined));
  });
});
