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

  it('shows headings, lists and rules instead of their markdown marks', () => {
    const reply = '### Day 1\nStart **early**.\n\n- Tea garden\n* Lake\n\n---\n\n1. Pack\n2. Go\nEnjoy\nit';

    expect(component.formatMessage(reply)).toBe(
      '<h4>Day 1</h4><p>Start <strong>early</strong>.</p><ul><li>Tea garden</li><li>Lake</li></ul><hr>' +
        '<ol><li value="1">Pack</li><li value="2">Go</li></ol><p>Enjoy<br>it</p>',
    );
  });

  it('keeps numbering across the notes between numbered items', () => {
    expect(component.formatMessage('1. Pack\n   - Hat\n2. Go')).toBe(
      '<ol><li value="1">Pack</li></ol><ul><li>Hat</li></ul><ol><li value="2">Go</li></ol>',
    );
  });

  it('leaves ordinary text alone', () => {
    expect(component.formatMessage('2 * 3 * 4 is 24, #1 pick')).toBe('2 * 3 * 4 is 24, #1 pick');
  });

  it('shows tables as rows', () => {
    expect(component.formatMessage('| Item | Cost |\n|---|:---:|\n| Bus | **500** |')).toBe(
      '<table><tr><th>Item</th><th>Cost</th></tr><tr><td>Bus</td><td><strong>500</strong></td></tr></table>',
    );
  });

  it('escapes HTML inside every kind of block', () => {
    const html = component.formatMessage('# <b>a\n- <i>b\n1. <u>c\n| <s>d | e |\n|---|---|');
    expect(html).not.toMatch(/<(b|i|u|s)>/);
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
