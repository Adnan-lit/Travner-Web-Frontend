import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AIChatService, AIChatSession } from '../../services/ai-chat.service';
import { AIChatComponent } from './ai-chat.component';

describe('AIChatComponent', () => {
  let fixture: ComponentFixture<AIChatComponent>;
  let component: AIChatComponent;

  const session: AIChatSession = { id: 's1', messages: [], createdAt: new Date(), updatedAt: new Date() };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AIChatComponent],
      providers: [
        {
          provide: AIChatService,
          useValue: {
            models$: of(['openrouter/free', 'example/backup-model:free']),
            sessions$: of([]),
            getCurrentSession: () => session,
            getCurrentModel: () => null,
            switchModel: () => undefined,
          },
        },
      ],
    });
    TestBed.overrideComponent(AIChatComponent, { set: { template: '' } });
    fixture = TestBed.createComponent(AIChatComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('escapes HTML before formatting', () => {
    expect(component.formatMessage('<img src=x onerror=alert(1)> **hi**')).toBe(
      '&lt;img src=x onerror=alert(1)&gt; <strong>hi</strong>',
    );
  });

  it('names models for people', () => {
    expect(component.getModelDisplayName('openrouter/free')).toBe('Auto (free models)');
    expect(component.getModelDisplayName('example/backup-model:free')).toBe('backup-model');
  });

  it('offers the models the server allows, with the first selected', () => {
    expect(component.availableModels).toEqual(['openrouter/free', 'example/backup-model:free']);
    expect(component.selectedModel).toBe('openrouter/free');
  });
});
