import { TestBed } from '@angular/core/testing';
import { Post } from '../../../models/post.model';
import { PostFormComponent } from './post-form.component';

describe('PostFormComponent', () => {
  it('keeps what the user typed when another input changes', () => {
    TestBed.configureTestingModule({ imports: [PostFormComponent] });
    TestBed.overrideComponent(PostFormComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(PostFormComponent);
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('initial', { id: 'p1', title: 'Old title', content: 'Old story' } as Post);
    fixture.detectChanges();

    fixture.componentInstance.form.patchValue({ title: 'New title' });
    // The editor passes a fresh media list on every change detection
    fixture.componentRef.setInput('existingMedia', []);
    fixture.componentRef.setInput('saving', true);
    fixture.detectChanges();

    expect(fixture.componentInstance.form.value.title).toBe('New title');
  });
});
